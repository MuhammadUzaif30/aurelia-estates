# Runbook: staging up and down

What to do when the owner says **"up"** or **"down"**. The background, the costs and what each stack holds are in [infra/README.md](../infra/README.md).

Only `infra/envs/staging/ephemeral` goes up and down. Never apply or destroy `bootstrap`, `envs/shared` or `envs/staging/persistent` as part of this.

"Up", "down" and deploys run on GitHub. Doing them from your own machine still works, and is the way out when a workflow can't.

## The short version

| To | Run |
| --- | --- |
| Bring staging up from the newest snapshot | `gh workflow run staging-up.yml --ref main` |
| Let in a new IP address while it's up | the same again, after updating the secret (below) |
| Deploy the newest `main` to a running staging | nothing: it happens after every build. By hand: `gh workflow run deploy-staging.yml --ref main` |
| Go back to an older version | `gh workflow run deploy-staging.yml --ref main -f image_tag=<full commit>` |
| Take staging down, keeping a snapshot | `gh workflow run staging-down.yml --ref main -f confirm=down` |
| Keep a session past 4 hours | `gh variable set STAGING_KEEP_UNTIL --body 2026-12-31T18:00:00Z` (at most 24 hours ahead) |

Follow a run with `gh run watch`. Its summary has the site address, the dashboard and the snapshot.

**Your IP address** is a masked secret. Update it without printing it:

```sh
printf '%s/32' "$(curl -fsS https://checkip.amazonaws.com)" | gh secret set STAGING_ALLOWED_CIDR --env staging
```

For one run only, "Staging up" also takes it as the `allowed_ip` input, which it masks.

## What the workflows do by themselves

- **Plan check** (`infra/scripts/plan-gate.mjs`): "up" may only create, with the database from the chosen snapshot. On a running staging it may only change the WAF's address list. "Down" may only destroy, and exactly what Terraform's state holds. Anything else stops before AWS is touched.
- **Guard** (`staging-guard.yml`, every hour): takes staging down, with a snapshot, after 4 hours or once the month's usage reaches $15. The extension doesn't lift the $15. "Staging up" refuses to start while the guard is off; GitHub turns scheduled workflows off after 60 days without activity (`gh workflow enable staging-guard.yml`).
- **What starts the guard:** "Staging up" starts an hourly chain of guard runs that ends once staging is down. A waiting run shows as "Waiting" under Actions; leave it. GitHub's own schedule also starts the guard, but it can be hours late. The hour is the wait timer of the `staging-clock` environment (60 minutes, `main` only), and "Staging up" refuses to start without it.
- **Backup timers** inside AWS, 6 hours after the start, in case the guard never ran: the app goes to zero tasks and the database stops. Nothing is deleted, and the NAT gateway keeps costing. **AWS starts a stopped database again after 7 days,** so still run "down".
- **Migrations:** "up" runs any that are newer than the snapshot; the snapshot itself is the way back. A deploy takes a snapshot first (`aurelia-staging-premigrate-…`).

## When something goes wrong

| What happened | What to do |
| --- | --- |
| "Up" failed partway | Staging is half up and costs money. Run "down", then try again |
| "Down" failed | The alert inbox gets an email. Run it again; if it fails twice, use the local routine below |
| "Error acquiring the state lock" | Make sure no run is active, then `terraform -chdir=infra/envs/staging/ephemeral force-unlock <ID>` |
| A deploy failed its smoke test or an alarm went off | Nothing: it rolled back, and the old version is serving. The log says which check failed |
| **A migration failed** | Nothing was deployed, and the old version is still serving. The run names the snapshot from just before. Fix it with a new migration; restoring that snapshot loses what was written since, so that's the owner's call |
| The plan check stopped a run | Read the names it lists. Don't work around it |
| The guard says a NAT gateway runs but the state is empty | Something was left behind. Find it with `infra/scripts/staging-verify-down.sh` |

Settings that live in Terraform (environment variables, CPU, alarms) don't change with a deploy. They reach staging at the next "up".

# From your own machine

## Rules for both

- **"Up" and "down" start the routine; they don't approve a plan.** Show a short summary of each plan and wait for the owner's OK before applying it. The owner can pre-approve with conditions; then go on only while every condition holds.
- **Stop and show the owner** anything the plan has that this page doesn't expect. Don't work around it.
- **Run from an up-to-date `main`** with a clean working tree.
- **Private values:** source `~/.config/aurelia/ses.env` only inside the command that needs it. Never print the email addresses or the owner's IP address. Never print values from `terraform show -json`: it holds sensitive values in plain text.
- **Plan files** hold sensitive values too. Keep them in a temporary directory outside the repository and delete them afterwards.
- **Never delete a snapshot** unless the owner names it.
- If AWS refuses the session, ask the owner to run `aws login`.

## Up

Takes about 15 to 25 minutes and costs about $0.165 an hour while it's up.

### 1. Check the starting point

```sh
git fetch origin && git switch --detach origin/main && git status -s
export AWS_REGION=ap-southeast-2 AWS_PAGER=""
aws sts get-caller-identity --query Account --output text        # the account_id default in infra/envs/shared/variables.tf
terraform -chdir=infra/envs/staging/ephemeral init -input=false
terraform -chdir=infra/envs/staging/ephemeral state list | wc -l # 0 when staging is down
```

If the state isn't empty, staging is already up or half up. Say so, and don't go on as if it were a fresh start.

### 2. Pick the data and the images

**By default, restore the newest final snapshot,** so every session carries on from the last one:

```sh
SNAPSHOT=$(aws rds describe-db-snapshots --snapshot-type manual \
  --query "sort_by(DBSnapshots[?starts_with(DBSnapshotIdentifier,'aurelia-staging-final-') && Status=='available'],&SnapshotCreateTime)[-1].DBSnapshotIdentifier" \
  --output text)
IMAGE_TAG=$(aws ecr describe-images --repository-name aurelia-app --no-paginate \
  --query 'sort_by(imageDetails,&imagePushedAt)[-1].imageTags[0]' --output text)
aws ecr describe-images --repository-name aurelia-tools --image-ids imageTag="$IMAGE_TAG" --query 'length(imageDetails)'   # 1
git merge-base --is-ancestor "$IMAGE_TAG" origin/main && echo "images are from main"
echo "$SNAPSHOT $IMAGE_TAG"
```

- **If `SNAPSHOT` is `None`, stop and ask.** Never fall back to an empty database on your own. A fresh database is used only when the owner asks for one; then leave `TF_VAR_restore_db_from_snapshot` unset.
- Any newer commits on `main` without images should be docs or Terraform only. If not, the images workflow hasn't finished or has failed.

### 3. Plan

Use the same shell as step 2. The parentheses keep the private values out of it.

```sh
PLANS=$(mktemp -d)
( . ~/.config/aurelia/ses.env
  export TF_VAR_ses_from TF_VAR_enquiry_notify_email
  export TF_VAR_allowed_ingress_cidr="$(curl -fsS https://checkip.amazonaws.com)/32"
  export TF_VAR_image_tag="$IMAGE_TAG" TF_VAR_restore_db_from_snapshot="$SNAPSHOT"
  terraform -chdir=infra/envs/staging/ephemeral plan -input=false -no-color -out="$PLANS/up.tfplan" >"$PLANS/plan.log" 2>&1 \
    || grep -A8 Error "$PLANS/plan.log" )
terraform -chdir=infra/envs/staging/ephemeral show -no-color "$PLANS/up.tfplan" | grep -E '^  # |^Plan:|snapshot_identifier'
```

**Expected:** only creates, 0 to change, 0 to destroy (102 to add as of 2026-12-17), and `snapshot_identifier` on the database is the snapshot you picked. Tell the owner the count, the snapshot, the image commit and the hourly cost, then wait for the OK.

### 4. Apply

```sh
terraform -chdir=infra/envs/staging/ephemeral apply -input=false "$PLANS/up.tfplan"
rm -r "$PLANS"
```

If the apply fails partway, staging is half up and already costs money. Tell the owner straight away, with the error.

### 5. One-off tasks

| Task | Restored database | Fresh database |
| --- | --- | --- |
| `infra/scripts/ecs-run.sh db-setup` | Only after a database password rotation | Yes, first |
| `infra/scripts/ecs-run.sh migrate` | Only if `main` has migrations newer than the snapshot: show them and get the owner's OK | Yes, second |
| `infra/scripts/ecs-run.sh admin-bootstrap` | No: the admin is in the snapshot | Yes, last |

To look for newer migrations, compare their dates with the snapshot's time (the end of its name, in UTC):

```sh
git log --oneline --since="YYYY-MM-DDThh:mm:ssZ" "$IMAGE_TAG" -- prisma/migrations
```

### 6. Check, then report

```sh
URL=$(terraform -chdir=infra/envs/staging/ephemeral output -raw site_url)
curl -s -o /dev/null -w '%{http_code}\n' "$URL/"               # 200
curl -s -o /dev/null -w '%{http_code}\n' "$URL/admin/login"    # 200
curl -s -o /dev/null -w '%{http_code}\n' "$URL/api/health/db"  # 403: the WAF blocks it
aws ecs describe-services --cluster aurelia-staging --services app --query 'services[0].[runningCount,desiredCount]' --output text
aws logs filter-log-events --log-group-name /ecs/aurelia-staging --filter-pattern '"error"' --query 'events[].message' --output text
```

Give the owner the site address (it's new every session), the dashboard's address (`terraform output -raw dashboard_url`), the snapshot it came from and the hourly cost. The guard takes staging down 4 hours after it started.

### 7. Check the upload rules against real S3

Do this in the next session, and again after any change to the upload form, the media bucket or its CDN. The local S3 ignores these rules, so no other test proves them.

```sh
( export AWS_REGION=ap-southeast-2
  export S3_BUCKET="$(terraform -chdir=infra/envs/staging/persistent output -raw media_bucket_name)"
  export S3_PUBLIC_URL="$(terraform -chdir=infra/envs/staging/persistent output -raw media_public_url)"
  env -u AWS_ENDPOINT_URL npm run -s check:upload-rules )
```

Every line must say `PASS`:

- an oversized file, a wrong file type and an expired form are refused, and so are a changed file name and a missing pending tag;
- a pending upload can't be read through the media CDN (403), and the same file can once its tag is removed. The second half shows that the 403 came from the tag.

It uses the app's own upload form and deletes its test files. It takes about 20 seconds and prints no names, because the bucket's name contains the account ID. Then upload one photo in the admin: that covers the app's own role and the bucket's CORS rule, which this doesn't.

### While it's up

- **The owner suddenly gets 403 everywhere:** their IP address has probably changed. Update the secret and run "Staging up" again; only the WAF's address list changes.
- **Email:** SES is in its sandbox, so the visitor's automatic reply arrives only if the enquiry uses the verified address.
- **A policy that looks right may still fail.** The IAM simulator trusts the context you give it. Prove email with a real enquiry and `mail.alert_sent` / `mail.autoreply_sent` in the logs.

## Down

Takes about 15 to 20 minutes. Always use `infra/scripts/staging-down.sh`, never a plain `terraform destroy`: the script names the final snapshot.

### 1. Run the script

It asks for `yes` twice, so get the owner's OK for each step, or a pre-approval that covers both.

From a terminal:

```sh
( . ~/.config/aurelia/ses.env
  export TF_VAR_ses_from TF_VAR_enquiry_notify_email AWS_REGION=ap-southeast-2 AWS_PAGER=""
  export TF_VAR_allowed_ingress_cidr="$(curl -fsS https://checkip.amazonaws.com)/32"
  export TF_VAR_image_tag="$(aws ecs describe-task-definition --task-definition aurelia-staging-app \
    --query 'taskDefinition.containerDefinitions[0].image' --output text | sed 's/.*://')"
  infra/scripts/staging-down.sh )
```

An agent has no terminal to answer from. Run the same block in the background with its input held open on a named pipe, and send `yes` only after the OK:

```sh
W=$(mktemp -d); mkfifo -m 600 "$W/in"; exec 3<>"$W/in"
# in the block above: infra/scripts/staging-down.sh <&3 >"$W/log" 2>&1
echo yes >"$W/in"   # once per approved step
```

The prompts themselves don't show in the log. Step 1 is waiting when `Plan: only final_snapshot_identifier changes` appears, and step 2 when the list ends with `Plan: … to destroy`.

### 2. What to expect

1. **Name the snapshot:** only `final_snapshot_identifier` changes, in Terraform's records. The script stops by itself on anything else.
2. **Destroy:** 0 to add, 0 to change, and exactly as many to destroy as `terraform state list` shows without its `data.` lines. **Stop if the list has** the media bucket itself, the media distribution, an SES identity, a Secrets Manager secret, an ECR repository or anything from `bootstrap`. The bucket's CORS rule and the two SES SSM parameters do belong to the session.

The database and the CloudFront VPC origin are the slowest.

### 3. Verify

```sh
export AWS_REGION=ap-southeast-2 AWS_PAGER=""
# All of these print nothing
terraform -chdir=infra/envs/staging/ephemeral state list
aws ec2 describe-nat-gateways --filter Name=state,Values=pending,available,deleting --query 'NatGateways[].NatGatewayId' --output text
aws elbv2 describe-load-balancers --query 'LoadBalancers[].LoadBalancerName' --output text
aws ecs list-clusters --query 'clusterArns' --output text
aws rds describe-db-instances --query 'DBInstances[].DBInstanceIdentifier' --output text
aws cloudfront list-vpc-origins --query 'VpcOriginList.Items[].Id' --output text
aws wafv2 list-web-acls --region us-east-1 --scope CLOUDFRONT --query 'WebACLs[].Name' --output text
# Only "aurelia-staging media"
aws cloudfront list-distributions --query 'DistributionList.Items[].Comment' --output text
# The new final snapshot, "available"
aws rds describe-db-snapshots --snapshot-type manual --query 'DBSnapshots[].[DBSnapshotIdentifier,Status]' --output text
```

The account also has two EC2 instances and an Elastic IP from another project. Leave them alone.

### 4. Report

The session's rough cost, the snapshots that now exist, which older ones could go (a restored session's final snapshot carries its data forward), and what stays on. The next "up" picks the new snapshot by itself.
