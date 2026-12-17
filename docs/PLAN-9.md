# Phase 9 plan: the pipeline

**Status:** accepted by the owner on 2026-12-17, all nine recommendations, with the additions below. Where the text further down differs, these win.

## The owner's additions
1. **Smoke and WAF tests run inside the VPC,** as a one-off ECS task.
2. **"Up" takes an optional IP address,** masked, that overrides the stored secret for that run.
3. **A failed migration** stops the deploy before any new version starts, so the old one keeps serving. The snapshot taken before it is kept. Restoring that snapshot is the owner's call. Prod migrations always wait for approval.
4. **The backup timer only scales down or stops, never deletes.** It sets the app to zero tasks and stops the database; the NAT gateway stays. That saves about $0.055 of the $0.165 an hour. **AWS starts a stopped database again after 7 days,** so this buys time and isn't a teardown.
5. **The new role's trust uses the immutable subject form** (owner and repository with their IDs). Today's apply role is cut down to image pushes only once the new role is proven, in a last PR.

## Summary

| Part | Recommendation |
| --- | --- |
| 1. Up and down | Two manually started workflows. A script checks each plan and replaces reading it by eye. |
| 2. Auto-teardown | An hourly guard destroys staging after 4 hours or over a spending limit. A timer inside AWS covers GitHub failing. |
| 3. Deploys | Blue/green on every push to `main` while staging is up. **Use ECS's own blue/green, not CodeDeploy.** |
| 4. Permissions | A new role that only the `staging` environment can use. Today's apply role keeps only image pushes. |
| 5. Prod | Document it, don't build it. |
| 6. Cost | About $0 extra a month; a deploy costs a few cents. |

**Found while planning, worth fixing first:** the `aurelia-monthly` budget counts AWS credits as negative spend. This month it shows $0.00, while real usage is $3.51. Its $10, $25 and $50 alerts can't fire until the credits run out. The account's older $20 budget excludes credits and is right.

## What limits the design
- **The repository is public.** Assume anyone can read workflow logs, summaries and artifacts, and that inputs typed into a manual run may show there.
- **The WAF admits one address,** so a GitHub runner gets 403 from the site. Smoke tests have to run inside the VPC.
- **Staging is usually down.** A push to `main` has to cope with nothing being there to deploy to.
- **The `staging` and `prod` GitHub environments exist,** both limited to `main`. `prod` already requires your review; `staging` doesn't.

## 1. Staging up and down

Two workflows, `staging-up.yml` and `staging-down.yml`, started from the Actions tab or with `gh workflow run`. Both use the `staging` environment.

### Inputs

| Workflow | Input | Default |
| --- | --- | --- |
| up | `data`: `latest` or `fresh` | `latest` |
| up | `image_tag`: a commit on `main` | the newest pushed image |
| down | `confirm`: type `down` | none |

The optional `allowed_ip` input is the one that carries an address. The job reads it from the event file and masks it before any step can print it.

### Where the private values come from

| Value | Source in CI | How it stays private |
| --- | --- | --- |
| Your IP address | `STAGING_ALLOWED_CIDR`, a secret on the `staging` environment | GitHub masks it. The job also masks the address without its `/32`, which GitHub wouldn't. |
| SES sender and enquiry address | Read from the live SES identities by `ci-ses-vars.sh`, as PR plans do today | Masked before use; nothing stored in GitHub |
| Alert address | Not needed: only the persistent stack uses it, and that stays a local apply | Never reaches these workflows |
| Database snapshot | The same "newest final snapshot" lookup as the runbook | Not private |

You'd set or change your IP with one command, which never shows it:

```sh
printf '%s/32' "$(curl -fsS https://checkip.amazonaws.com)" | gh secret set STAGING_ALLOWED_CIDR --env staging
```

If your address changes mid-session, run that and start "up" again. With staging already up, the plan should change only the WAF's address list, and the check allows exactly that.

### What "up" does
1. Refuses to start if the teardown guard (part 2) is disabled.
2. Picks the images and the snapshot. With `latest` and no snapshot, it fails; it never falls back to an empty database.
3. Plans, then runs the **plan check**.
4. Applies that same plan in the same job.
5. Runs the one-off tasks: `migrate` for a restored database; `db-setup`, `migrate` and `admin-bootstrap` for a fresh one.
6. Runs the smoke tests (part 3), and puts the site address, snapshot, image and teardown time in the run's summary.

### What "down" does
`staging-down.sh` gains a non-interactive mode, where the plan check answers instead of you. Then the runbook's "verify" list runs as a script, and any leftover fails the run.

### The plan check
A small, unit-tested script, `infra/scripts/plan-gate.py`, reads the plan and allows only three shapes:

| Mode | Allowed |
| --- | --- |
| up, from nothing | creates only, and the database restored from the chosen snapshot |
| up, already running | an in-place change to the WAF's address list only |
| down | destroys only, matching the state exactly, with nothing from the other stacks |

Anything else stops the run before AWS is touched.

### Logs and plan files
- **Logs:** only resource names and actions are printed, as PR plans do now. Terraform's full output goes to a file on the runner, and only masked error lines are shown.
- **Plan files** hold private values in plain text, so they're never uploaded as artifacts. That's why planning and applying share one job.

### The local routine stays
`docs/RUNBOOK.md` keeps today's steps as the fallback. Both use the same Terraform state and its lock, so they can't run at the same time.

## 2. Auto-teardown

**Layer 1: the guard, `staging-guard.yml`.** It runs every hour, at an odd minute because GitHub delays jobs on the hour. It tears staging down, through the same code as "down", when either is true:
- **Too old:** up longer than **4 hours**, measured from the NAT gateway's creation time. Both sessions so far took about 2 to 2.5 hours.
- **Over budget:** this month's usage has passed a limit, **$15** to start with. This is the budget trigger. Reading the budget from the guard needs nothing new in AWS.

To keep a session longer, set an environment variable, `STAGING_KEEP_UNTIL`, to a time at most 24 hours ahead. The guard ignores anything later. The over-budget rule ignores the extension.

A teardown always takes the final snapshot first, so an early one loses time, not data. If it fails, the guard sends a message to the alert topic.

**Layer 2: a timer in AWS, for when GitHub is the problem.** "Up" also creates two one-time EventBridge schedules for 6 hours ahead. They call AWS directly, with no Lambda:
- set the app to zero tasks;
- stop the database.

That stops about $0.055 of the $0.165 an hour and deletes nothing. A later "down" starts the database again first, so its final snapshot is taken the usual way. A normal "down" removes the schedules too.

**Why not let AWS Budgets tear it down?**
- **It's slow:** budget figures update up to three times a day, 8 to 12 hours apart. By then, a forgotten session has cost about $2.
- **It can't do it alone:** a budget action can attach a policy or stop a named EC2 or RDS instance, but it can't run Terraform. Calling GitHub from AWS would need a Lambda and a stored GitHub token.

**Known gap:** GitHub turns off scheduled workflows in a public repository after 60 days without activity. That's why "up" checks the guard first, and why layer 2 exists.

## 3. Deploys on push to main

### Use ECS's own blue/green, not CodeDeploy
You asked for CodeDeploy. I'd change that: AWS's documentation now recommends ECS blue/green over CodeDeploy for ECS.

| | ECS blue/green | CodeDeploy |
| --- | --- | --- |
| Extra AWS resources | second target group, test listener, one role | the same, plus an application, a deployment group and Lambda hooks |
| Testing before the switch | the deployment pauses and the pipeline decides | a Lambda function has to run the tests |
| Terraform | all on the ECS service | a separate resource, and the service stops accepting normal updates |
| Our provider and CLI | support it already | support it |

The reason to pick CodeDeploy is having its name in the portfolio.

### The flow
`deploy-staging.yml` starts when the Images workflow succeeds on `main`.

1. **Is staging up?** If not, it ends green with "images ready, staging is down". The next "up" uses them.
2. **Migrate:** runs `migrate` from the new tools image. The old version is still serving, so **migrations must work with both versions**: add first, remove in a later release.
3. **Start green:** copies the current task definition, changes only the image, and updates the service. Visitors stay on blue.
4. **Test green, then pause:** ECS points the test listener at green and waits. The smoke tests run against it.
5. **Switch or roll back:** if they pass, the pipeline tells ECS to continue, and all traffic moves at once. If they fail, or nobody answers in 15 minutes, it rolls back and visitors never saw it.
6. **Watch:** both versions run for 10 more minutes. The smoke tests run again, through CloudFront this time. A CloudWatch alarm or a failed test rolls back to blue.
7. **Finish:** blue stops. The run's summary shows the result.

### What rolls back, and when

| Problem | Caught by | Visitors affected |
| --- | --- | --- |
| Green never becomes healthy | ECS health checks | No |
| Green is healthy but broken | Smoke tests on the test listener | No |
| Broken only through CloudFront | Smoke tests after the switch | Briefly |
| Errors or slowness under traffic | Alarms during the 10 minutes | Briefly |

A rollback changes the app only, never the database.

### The smoke tests
One script, `scripts/smoke.ts`, runs as a one-off ECS task from the tools image. It only reads: no uploads, enquiries or sign-ins.

| Target | Checks |
| --- | --- |
| **Test listener,** inside the VPC, port 8080 | `/api/health`; `/api/health/db` (the app can reach its database); home, listings, one listing and the admin sign-in page; a real 404; security headers |
| **CloudFront,** the real address | the same pages over HTTPS; a build asset; `/api/health/db` refused; the WAF in the path |

**How the test task gets past the WAF:** its traffic leaves through our NAT gateway, so the WAF's allowlist gets that one address too. Only tasks in our VPC use it. That avoids opening the WAF to GitHub's runners or keeping a secret bypass header.

### Changes to the ephemeral stack
- A second target group, a test listener on 8080 open only to the one-off tasks, and a listener rule ECS can switch.
- A role that lets ECS move the traffic, with AWS's managed policy for it.
- Terraform stops managing which task definition and target group the service uses; the pipeline does. Otherwise the next apply would undo a deploy.
- The 5xx and response-time alarms have to watch the whole load balancer. Today they watch one target group, and would miss green. The unhealthy alarm is needed on both, which makes 11 alarms, one over the free tier ($0.10 a month at most).

### To prove on the real thing
- **Creating the service from nothing:** the pause may also apply to the very first deployment, and Terraform would then wait on it. If so, "up" has to answer it.
- **Alarm rollback:** AWS's pages don't agree on whether alarms roll back this deployment type. The pipeline will also watch the alarms and trigger the rollback itself.
- **Forms open during a switch:** a page loaded from the old version may fail its first submit on the new one. Worth measuring before any prod.

## 4. Permissions

### Split the role
Today `aurelia-gha-apply` can be used by any workflow on `main`. Adding the power to create and destroy infrastructure there would hand it to the image build too. So:

| Role | Usable by | Can do |
| --- | --- | --- |
| `aurelia-gha-plan` (as now) | pull requests and `main` | read |
| `aurelia-gha-apply` (narrowed) | `main` | push images; loses its state access and its trust in the two environments |
| **`aurelia-gha-staging` (new)** | the `staging` environment only | the list below |

### What each stack needs

| Stack | Applied by | New CI permissions |
| --- | --- | --- |
| `bootstrap` | you, locally | none, ever |
| `envs/shared` | you, locally | none |
| `envs/staging/persistent` | you, locally | none: it holds the secrets, media, email identity and audit log, and rarely changes |
| `envs/staging/ephemeral` | CI | the list below |

### The ephemeral list
Taken from what Terraform really called on 2026-12-17, from CloudTrail. Entries marked * come from the docs or the code instead, because those calls haven't run yet or don't show up there. Expect to add one or two after the first run.

| Service | Actions | Limited to |
| --- | --- | --- |
| All | AWS's `ReadOnlyAccess` policy | read only, the same as the plan role |
| State* | read and write the ephemeral state, its lock and its key | `staging/ephemeral/*`; no other stack's state |
| VPC | create and delete for the VPC, subnets, routes, internet and NAT gateways, Elastic IP, endpoint, flow logs, security groups and their rules; `CreateTags`; `ModifyVpcAttribute` | Sydney; changes and deletes only on things tagged `Project=aurelia` |
| Load balancer | create, delete and modify load balancers, target groups, listeners and rules; `AddTags`* | names starting `aurelia-staging` |
| ECS | create, update and delete the cluster and service; register and deregister task definitions; `RunTask`*, `StopTask`*, `ContinueServiceDeployment`*, `StopServiceDeployment`*, `TagResource`* | the `aurelia-staging` cluster and `aurelia-staging-*` families. `DeregisterTaskDefinition` can't be limited |
| RDS | create, restore, modify and delete the instance; its subnet and parameter groups; `CreateDBSnapshot`*, `AddTagsToResource`* | `aurelia-staging*`. **No `DeleteDBSnapshot`** |
| RDS's own password secret* | `secretsmanager:CreateSecret`, `TagResource`; `kms:DescribeKey`, `CreateGrant` | RDS-made secrets and AWS-managed keys. **No `GetSecretValue`** |
| CloudFront | create, update and delete the distribution and VPC origin; `TagResource`* | can't create by name; denied on the media distribution |
| WAF (`us-east-1`) | create, update and delete the web ACL and IP set; `TagResource`* | `aurelia-staging-*` |
| S3 | `PutBucketCORS` | the media bucket's CORS rule only; no objects |
| SSM | `PutParameter`, `DeleteParameter`, `AddTagsToResource`* | the two email parameters |
| Logs | create and delete log groups, `PutRetentionPolicy`, `TagResource`*, `PutMetricFilter`*, `DeleteMetricFilter`* | this stack's log groups |
| CloudWatch* | put and delete alarms and dashboards, `TagResource` | `aurelia-staging*` |
| Scheduler* | create and delete schedules | `aurelia-staging-*` |
| SNS* | `Publish` | the alert topic, for a failed teardown |
| IAM | create, delete and tag roles; put and delete their inline policies; attach and detach one policy*; `PassRole`* | `aurelia-staging-*` roles, and only with the boundary attached. `PassRole` only to ECS, flow logs and Scheduler. Attach only the ECS load balancer policy |

### The boundary
It already allows every service above, so nothing has to be loosened. Two changes tighten it, and they fit (3.5 KB used of 6 KB):
- **Protect the new role** from being changed by CI, like the other two.
- **Never, for any CI role or any role CI creates:** delete a database snapshot; stop or delete the audit trail or its logs; delete the media bucket, the four app secrets, the image repositories or the SES identities.

### Bootstrap changes, in one PR you apply
1. The new role, its trust and its policies.
2. Narrow `aurelia-gha-apply`, and update the AWS whoami workflow to match.
3. The two boundary additions.
4. Session length of 2 hours for the new role. One hour is tight if "up" is slow.
5. Exclude credits from `aurelia-monthly`, so its alerts and the guard's limit work.

## 5. Prod

**Recommendation: document it, don't build it.** Prod needs a domain and SES production access, and you've decided against a domain. Left running, it would cost about $150 to $250 a month, by rough estimate. Staging already shows the pipeline, blue/green and rollback working.

What it would add:
- **Approval:** the `prod` environment, which already asks for your review and accepts only `main`.
- **Separate everything:** `envs/prod/persistent` and `envs/prod/ephemeral`, state under `prod/`, its own role trusted only by the `prod` environment, and its own secrets, bucket and alerts.
- **The same image, promoted:** prod deploys the exact image staging tested, never a rebuild.
- **Sturdier settings:** 2 app tasks, a standby database, deletion protection, a NAT gateway per zone, no IP allowlist, load balancer access logs.
- **No teardown guard,** and gradual traffic shifting instead of all at once.

This would go in a `docs/PROD.md` in the last PR.

## 6. Cost and risk

### Cost

| Item | Cost |
| --- | --- |
| GitHub Actions | free for public repositories |
| ECS blue/green, the roles, EventBridge schedules | nothing extra |
| Second app task during a deploy | under $0.01 |
| Pulling new images through the NAT gateway | a few cents per deploy |
| One alarm over the free tier | under $0.01 a session |
| A forgotten session with the guard | about $0.70 to $0.85, instead of $4 a day |

### Risks

| Risk | What we do about it |
| --- | --- |
| A private value reaches a public log | The one address input is masked before use; filtered output; no plan artifacts; a test that runs the output filter on sample text |
| The CI role is misused | Only the `staging` environment can use it, only from `main`; names and the boundary limit it; it can't delete snapshots or read secrets |
| The role lacks a permission mid-run | First run with you present and the local routine ready. Test "down" early, because a failed "down" keeps costing money |
| A job is cancelled during an apply | Runs queue instead of cancelling each other. If one dies anyway, the state survives; clear the lock and run "down" |
| The guard destroys a session you're using | 4 hours by default, an extension, and a snapshot every time |
| A migration breaks the old version during a deploy | The "works with both versions" rule, and a snapshot before a migration runs |
| Snapshots pile up | Cents each. The summary lists them; deleting stays your call |

### Order of PRs

| PR | What | Applied |
| --- | --- | --- |
| 9a | Bootstrap: role, boundary, budget fix | by you, or by me with your OK on the plan |
| 9b | The plan check, non-interactive `staging-down.sh`, the verify script, with tests | nothing |
| 9c | `staging-down.yml` and the guard | nothing |
| 9d | `staging-up.yml`, the in-AWS timer, the smoke tests, the NAT address in the allowlist | by the first run |
| **Session A** | First pipeline-driven up and down, plus phase 8's live test: email, bounce report, alarm, dashboard | by the pipeline |
| 9e | Blue/green in the ephemeral stack, alarm changes | at the next "up" |
| 9f | `deploy-staging.yml` | nothing |
| **Session B** | One good deploy, one broken on purpose that must roll back, and one guard teardown | by the pipeline |
| 9g | `docs/PROD.md`, runbook and roadmap | nothing |
| 9h | Today's apply role cut down to image pushes, after the new one is proven | bootstrap |

The guard and "down" come before "up", so the pipeline can never start something it can't stop. Session A still uses today's rolling deployment, so a problem there isn't confused with blue/green.
