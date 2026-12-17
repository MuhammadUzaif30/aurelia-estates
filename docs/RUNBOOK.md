# Runbook: staging up and down

What to do when the owner says **"up"** or **"down"**. The background, the costs and what each stack holds are in [infra/README.md](../infra/README.md).

Only `infra/envs/staging/ephemeral` goes up and down. Never apply or destroy `bootstrap`, `envs/shared` or `envs/staging/persistent` as part of this.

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
aws sts get-caller-identity --query Account --output text        # 525954222038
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

**Expected:** only creates, 0 to change, 0 to destroy (86 to add as of 2026-12-17), and `snapshot_identifier` on the database is the snapshot you picked. Tell the owner the count, the snapshot, the image commit and the hourly cost, then wait for the OK.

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

Give the owner the site address (it's new every session), the dashboard's address (`terraform output -raw dashboard_url`), the snapshot it came from and the hourly cost. Staging stays up until they say "down".

**Still to prove, in the first session after 2026-12-17** (remove this list once done):

1. **Email still sends** with the SES configuration set in place: one normal enquiry, then `mail.alert_sent` and `mail.autoreply_sent` in the logs. Do this first.
2. **Bounce reports:** an enquiry as `bounce@simulator.amazonses.com` brings a bounce report to the alert inbox.
3. **Alarms:** `aws cloudwatch set-alarm-state --alarm-name aurelia-staging-app-5xx --state-value ALARM --state-reason "Test"` brings an alarm email. That proves the delivery; a real 5xx would also prove the metric.
4. **Dashboard:** every graph shows data, the WAF and CloudFront ones included. The error graphs may be empty.

### While it's up

- **The owner suddenly gets 403 everywhere:** their IP address has probably changed. Plan again with the same values; only the WAF's address set should change.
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
