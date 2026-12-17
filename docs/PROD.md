# Prod: how it would work

**Status:** a description, not a plan to build. Nothing here exists in AWS. Prod needs a domain and SES production access, and the owner has decided against a domain for now. Staging already shows the same pipeline working.

## What stays the same
- **The same modules and the same images.** Prod runs the exact image staging tested, by commit SHA. It is never rebuilt.
- **The same deploy:** `infra/scripts/deploy-staging.sh`, made to take the environment's name. The new version starts beside the old one, is tested on the test listener, then takes over while the alarms are watched.
- **The same limits on CI:** a role per environment, the permissions boundary, the plan check and the redacted logs.

## What's different

| | Staging | Prod |
| --- | --- | --- |
| Who starts a deploy | every green build on `main` | by hand, with a commit staging already runs |
| **Approval** | none | the `prod` environment waits for the owner's review |
| **Migrations** | run by themselves, after a snapshot | **their own job, with its own approval** (below) |
| Traffic | all at once, then 10 minutes of watching | 10% first, the rest after 10 minutes, then 30 minutes of watching |
| App | 1 task | 2 or more, in two zones, with autoscaling |
| Database | single, destroyed after each session | a standby in a second zone, deletion protection, 14 days of backups |
| Network | 1 NAT gateway | 1 per zone |
| WAF | the owner's address only | open to everyone; managed rules and rate limits stay |
| Address | `*.cloudfront.net` | a domain in Route 53, with its own certificates |
| Email | SES sandbox | SES production access |
| Teardown guard | 4 hours, $15 a month | none; budget alerts only |
| Infrastructure changes | applied by the workflow if the plan check passes | the plan is shown, and the owner approves that exact plan |

## Migrations in prod
A migration can't be rolled back by switching traffic, so it never runs unattended:

1. The deploy workflow lists the new migration files and their SQL, then stops.
2. The owner reads them and approves the `migrate` job in the `prod` environment.
3. The job takes a database snapshot, waits for it, and migrates.
4. If it fails, the deploy ends there. The old version keeps serving and the snapshot stays. Restoring it is the owner's decision, because it would lose everything written since.

Every migration has to work with both the old and the new version, because both run during a deploy. Add first; remove in a later release.

## What has to be separate
- `infra/envs/prod/persistent` and `infra/envs/prod/ephemeral`, with state under `prod/`.
- A role `aurelia-gha-prod`, trusted only by `repo:…:environment:prod` in the immutable form, limited to `aurelia-prod*` names. The staging role can't touch prod, and the other way round.
- Its own secrets, media bucket, alert topic and SES configuration set.
- Better still, its own AWS account. Names and tags keep two environments apart in one account, but an account boundary does it properly.

## Before building it
1. Choose a domain and request SES production access.
2. Settle how several app tasks share their cache ([issue #9](https://github.com/MuhammadUzaif30/aurelia-estates/issues/9)). With two tasks, an admin's edit reaches only one of them at first.
3. Measure what happens to a form that was open during a switch: its first submit may fail on the new version.
4. Turn on load balancer access logs, WAF logs and Container Insights.

**Cost:** roughly $150 to $250 a month, left running. That's an estimate to refine before any decision.
