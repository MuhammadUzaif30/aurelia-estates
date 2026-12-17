# Phase 8e plan: monitoring and security

**Status:** decided by the owner on 2026-12-17, and built in two PRs (see "Order of work"). The persistent part was applied that day (PR #41: 16 added, 1 changed). The alarms and dashboard are applied at the next "up".

## Decisions
1. **Skipped:** WAF alarms, GuardDuty in Terraform, and the scheduled `media:reconcile`.
2. **Alerts go to the budget alert address,** a sensitive `TF_VAR_alert_email` kept in `~/.config/aurelia/alerts.env`. It's never committed or printed.
3. **CloudTrail logs are kept for 1 year,** in a bucket of their own: encrypted, versioned, no public access, TLS only.
4. **Bounce reports get their own topic,** apart from the alarms, because they name the visitor's address.
5. **The trail lives in the persistent stack,** not in `bootstrap` as first proposed. It still covers the whole account.

## Summary

| Piece | Verdict | Stack | Cost |
| --- | --- | --- | --- |
| Alert topic (SNS email) | Build | persistent, always on | $0 |
| Alarms: app, load balancer, database | Build, 10 alarms | ephemeral | $0 within the free tier |
| WAF alarms | **Skip: blocked in `us-east-1`** | none | none |
| Dashboard, WAF graphs included | Build, one | ephemeral | $0 within the free tier |
| SES bounces and complaints | Build | persistent, always on | $0 |
| CloudTrail trail | Build | persistent, always on | cents a month |
| GuardDuty | **Skip** | none | none (it would be roughly $1 to $3 a month) |
| Scheduled `media:reconcile` | **Skip: it could delete wanted photos** | none | none |

**Total:** a few cents a month always on, and nothing noticeable per session.

## What the organization's policy (SCP) allows

Checked on 2026-12-17 with read-only calls and the IAM simulator. No test resources were created.

- **`ap-southeast-2`:** CloudWatch alarms and dashboards, SNS, CloudTrail, GuardDuty, SES configuration sets and EventBridge Scheduler are all allowed.
- **`us-east-1`:** creating alarms, dashboards, SNS topics, trails and GuardDuty detectors is denied. Reading metrics is allowed.
- **Why it matters:** CloudFront and its WAF publish metrics only in `us-east-1`, and an alarm has to live in the same region as its metric. So those metrics can be graphed from Sydney but not alarmed on.
- **What already exists:** no trail, detector, SNS topic, alarm or dashboard in Sydney. The bootstrap budget and cost-anomaly emails stay as they are.

The simulator isn't proof: it was wrong about SES in session 2. Each piece counts as working only after the real check listed under it.

## The pieces

### 1. Alert topic
- **What:** one SNS topic in Sydney, `aurelia-staging-alerts`, with an email subscription from a sensitive variable.
- **Why always on:** AWS makes you click a confirmation link for each new subscription. In the ephemeral stack, that would be every session.
- **Encryption:** CloudWatch alarms can't publish to a topic that uses the AWS-managed SNS key, and a customer key costs about $1 a month. Alerts hold no secrets, so leave it off, with a written checkov skip.
- **Cost:** the first 1,000 emails a month are free.

### 2. Alarms for the app, load balancer and database
The free tier covers 10 standard alarms, so the list stops there. The thresholds are starting points.

| # | Alarm | Fires when |
| --- | --- | --- |
| 1 | App errors | 5 or more 5xx responses from the app in 5 minutes |
| 2 | Load balancer errors | 5 or more 5xx of its own in 5 minutes (no app to send to) |
| 3 | Unhealthy app | any unhealthy target for 3 minutes |
| 4 | Slow pages | p95 response time over 2 s for 10 minutes |
| 5 | App CPU | over 85% for 10 minutes |
| 6 | App memory | over 85% for 5 minutes (photo processing is the risk) |
| 7 | Database CPU | over 85% for 10 minutes |
| 8 | Database storage | under 2 GB free |
| 9 | Database connections | over 60 for 5 minutes |
| 10 | Enquiry alert failed | any `mail.alert_failed` or `mail.alert_crashed` in the app's log |

- **Number 10 matters most.** It would have reported the session 2 SES failure within minutes. It needs a log metric filter. It doesn't watch the visitor's automatic reply, which fails for every unverified address while SES is in its sandbox. Add `mail.autoreply_failed` once SES has production access.
- **No noise at teardown:** missing data counts as healthy, and Terraform deletes alarms before the things they watch.
- **Region:** all Sydney, no constraint.
- **Cost:** ephemeral. Outside the free tier, 10 alarms would be $1 and the log metric $0.30 a month, billed only for the time they exist.
- **Check:** force 5xx responses and confirm the email arrives.

### 3. WAF and CloudFront
- **Alarms: skip.** They'd have to be in `us-east-1`, where they're denied. Copying the metrics to Sydney with a scheduled function would work, but it isn't worth building and running for a site only one address can open.
- **Instead:** graphs on the dashboard, and the WAF's sampled requests, which were enough to debug session 2.
- **WAF logs: skip.** They'd go to `us-east-1` too, and the sampled requests are enough for one visitor.

### 4. Dashboard
- **What:** one dashboard with requests and 5xx, p95 latency, healthy targets, app CPU and memory, database CPU, storage and connections, plus allowed and blocked WAF requests. The WAF graphs read from `us-east-1`.
- **Why:** it's also the best screenshot for the portfolio README.
- **Cost:** ephemeral. Three dashboards are free; after that, $3 a month each.
- **Check:** the WAF graphs show data during a session. Reading across regions is allowed by the simulator, and reads from the command line worked.

### 5. SES bounces and complaints
- **What:** an SES configuration set that reports bounces, complaints and rejects to a topic of its own, `aurelia-staging-email-feedback`, set as the default on the sender identity. No app code changes.
- **Watch out:** `ses:SendEmail` is also checked against the configuration set. The app's role allows only `identity/*`, so this would probably **break email again** unless the role also allows that configuration set. Ship the permission first.
- **Privacy:** a bounce report includes the visitor's email address, and it goes to the alert inbox.
- **Region:** Sydney only, where SES already is. The sandbox doesn't block it.
- **Cost:** always on, $0.
- **Check:** send an enquiry as `bounce@simulator.amazonses.com`, AWS's test address, and confirm the report arrives. Then confirm a normal enquiry still sends both emails.

### 6. CloudTrail
- **What:** one multi-region trail, made in Sydney, recording management events to a private S3 bucket. SSE-S3 encryption, log file validation, and deletion after a year.
- **Why, when AWS already keeps 90 days of event history for free:** a trail can't be quietly edited, covers every region in one place, and is what a reviewer expects to see.
- **Region:** it must be created from Sydney; `us-east-1` refuses. Whether the SCP gets in the way of the multi-region setting shows only at apply. If it does, use a Sydney-only trail, which would miss most IAM and CloudFront changes.
- **Cost:** always on. The first copy of management events is free; S3 storage is cents. Leave data events off ($0.10 per 100,000 object-level events is how costs creep in).
- **Where:** the persistent stack (`modules/audit-trail`). The bucket has `prevent_destroy`.
- **Check:** log files arrive, and `aws cloudtrail validate-logs` passes.

### 7. GuardDuty
- **What:** threat detection over the account's CloudTrail, DNS and network activity, in Sydney, with findings sent to the alert topic.
- **Region:** Sydney only. `us-east-1` is denied, so it watches just this region.
- **Cost:** always on, free for 30 days. Then $4.60 per million CloudTrail events and $1.15 per GB of flow and DNS logs. My guess is $1 to $3 a month, but it covers **the whole account, including the other project's two EC2 instances**, so their traffic counts too.
- **Verdict: skip.** Staging is up for a few hours at a time and open to one address, so there's little to detect, and it could cost as much as everything else that's always on.
- **For portfolio screenshots,** it could be turned on by hand for the free trial, with AWS's sample findings, then off again. It stays out of Terraform.

### 8. Scheduled `media:reconcile`
- **What it was meant to do:** delete photos that no database row uses, once a day.
- **Why it's unsafe here:** the media bucket is always on, but the database changes per session. With a fresh or older database, photos that belong to another snapshot look unused, and `--apply` would delete them. Bucket versioning keeps deleted files for 30 days, so it could be undone, but only if someone noticed.
- **Also pointless here:** a daily schedule rarely fires during a session of a few hours, and unfinished uploads already expire after a day.
- **Region and cost:** no constraint in Sydney, and well under a cent a run. Cost isn't the reason to skip it.
- **Instead:** nothing now. If orphans ever pile up, add a manual dry-run task to `ecs-run.sh`. Schedule it only in production, where the database is permanent.

## Also skip from the original 8e list
- **Load balancer access logs:** the load balancer is internal, and the app's logs and metrics cover it.
- **X-Ray tracing:** needs OpenTelemetry in the app and a second container, for a single service with one database. Revisit it in phase 10 if tracing is a skill to show.

## Order of work
Two small PRs:
1. **Persistent stack:** the app role's permission to use the SES configuration set, the two topics and their subscriptions, the configuration set, and the trail with its bucket. Applied while staging is down, the safe time: an app still running with the old role could lose its email.
2. **Ephemeral stack:** the alarms and the dashboard. They appear at the next "up".

## To check in the next session
- A normal enquiry still sends the alert and the automatic reply, now that the configuration set is in place.
- An enquiry as `bounce@simulator.amazonses.com` produces a bounce report.
- An alarm email arrives.
- The dashboard shows data, the WAF graphs included.
