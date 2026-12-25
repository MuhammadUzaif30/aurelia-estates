# Aurelia Estates

[![CI](https://github.com/MuhammadUzaif30/aurelia-estates/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/MuhammadUzaif30/aurelia-estates/actions/workflows/ci.yml)
[![E2E full](https://github.com/MuhammadUzaif30/aurelia-estates/actions/workflows/e2e-full.yml/badge.svg?branch=main)](https://github.com/MuhammadUzaif30/aurelia-estates/actions/workflows/e2e-full.yml)

A real-estate site for a fictional agency in Islamabad, with its own admin panel. It runs on AWS from Terraform, with blue/green deploys that roll back by themselves.

![The home page: a modern villa at dusk under the line "Extraordinary homes, quietly found."](docs/images/home-staging.webp)
<sub>The home page on live staging, 22 December 2026. The villa is an illustrative render.</sub>

**In one minute**

- **A complete product:** public site, admin panel, photo and 360° uploads, enquiries by email.
- **Real infrastructure:** CloudFront, WAF, ECS Fargate, RDS, S3 and SES, all in Terraform.
- **Safe deploys:** I deployed a version that was broken on purpose. AWS rolled it back in about 8 minutes, and all 264 visitor requests made meanwhile succeeded.
- **Controlled cost:** staging exists only while it's needed, for about $0.17 an hour, and takes itself down after 4 hours.

Staging is normally down, so there's no permanent demo link. The images here show it running, and it [runs locally](#run-it-locally) in a few commands.

![Scrolling the home page lifts the villa's upper floor, then a listing opens](docs/images/demo.gif)
<sub>Local app.</sub>

**Contents:** [Features](#features) · [Stack](#stack) · [Architecture](#architecture) · [How a deploy works](#how-a-deploy-works) · [Security](#security) · [Cost](#cost) · [Decisions](#decisions-and-trade-offs) · [Problems found on AWS](#problems-found-and-fixed-on-real-aws) · [Known limits](#known-limits) · [Run it locally](#run-it-locally) · [Screenshots](#screenshots) · [Credits](#credits)

## Features

**For visitors**
- Search and filters kept in the URL, with grid and 3D map views
- Listing pages with a gallery, floor plan, 360° tour and enquiry form
- Prices in crore and lakh, plot sizes in kanal and marla
- Light and dark themes, and reduced motion respected

**For the agency**
- Listings with drafts, a preview, a publish checklist and redirects from old addresses
- Uploads straight from the browser to S3, checked and resized on the server
- An enquiry inbox with status, notes, an assigned agent, follow-up dates and a retry for failed alerts
- Agents, site settings, and a password change that signs out every other session

## Stack

| Part | Built with |
| --- | --- |
| App | Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind CSS 4 |
| Motion and 3D | GSAP, Lenis, Three.js, MapLibre |
| Data | PostgreSQL 16, Prisma 7 |
| AWS | CloudFront, WAF, ECS Fargate, RDS, S3, SES, Secrets Manager, CloudWatch, CloudTrail |
| Delivery | Terraform, GitHub Actions with OIDC, Docker |
| Tests | Vitest, Playwright, axe-core, Moto (local S3), aws-ses-v2-local (local email) |

## Architecture

```mermaid
flowchart TB
  visitor(["Browser"])
  owner(["Owner's inbox"])
  gha["GitHub Actions<br/>OIDC, no stored keys"]

  subgraph edge["AWS edge"]
    waf["WAF"]
    site["CloudFront: site"]
    media["CloudFront: media"]
  end

  subgraph sydney["AWS Sydney, ap-southeast-2"]
    subgraph vpc["VPC, two availability zones"]
      nat["NAT gateway<br/>public subnet"]
      subgraph appnet["Private app subnets"]
        alb["Internal load balancer"]
        subgraph app["App on ECS Fargate"]
          blue["Blue: serving"]
          green["Green: only<br/>during a deploy"]
        end
        tasks["One-off tasks<br/>migrate, smoke test"]
      end
      subgraph dbnet["Private database subnets"]
        rds[("RDS PostgreSQL 16")]
      end
    end
    s3[("S3: media")]
    ses["SES: email"]
    sm["Secrets Manager<br/>SSM parameters"]
    ecr["ECR: images"]
    cw["CloudWatch<br/>logs, alarms, dashboard"]
    sns["SNS: alerts"]
  end

  visitor -->|HTTPS| waf --> site
  visitor -->|photos| media --> s3
  visitor -->|admin uploads| s3
  site -->|VPC origin| alb --> app
  tasks -->|test listener| alb
  tasks --> rds
  app --> rds
  app -->|S3 endpoint| s3
  app --> nat --> ses
  ecr -.->|image| app
  sm -.->|at task start| app
  app -.->|logs, metrics| cw
  cw --> sns --> owner
  ses -->|bounces| sns
  gha -->|push images| ecr
  gha -->|deploy| app
```

The infrastructure is split by lifetime, so a session can be destroyed without losing anything:

| Terraform stack | Holds | Lifetime |
| --- | --- | --- |
| [`bootstrap`](infra/bootstrap) | state bucket, GitHub roles, budget alerts | always on |
| [`envs/shared`](infra/envs/shared) | the two image repositories | always on |
| [`envs/staging/persistent`](infra/envs/staging/persistent) | media and its CDN, secrets, email identity, alert topics, audit trail | always on |
| [`envs/staging/ephemeral`](infra/envs/staging/ephemeral) | network, database, app, load balancer, site CDN, WAF, alarms | up for a session, then destroyed with a snapshot |

More detail: [infra/README.md](infra/README.md).

## How a deploy works

```mermaid
flowchart LR
  pr["Pull request<br/>lint, types, tests,<br/>Trivy, CodeQL"] --> main["Merge to main<br/>CI again"]
  main --> img["Build images once<br/>push to ECR"]
  img --> scan{"ECR scan:<br/>critical or high?"}
  scan -->|yes| stop["Stop"]
  scan -->|no| mig["Snapshot and migrate<br/>only if needed"]
  mig --> green["Start green<br/>beside blue"]
  green --> smoke{"Healthy, and<br/>smoke test passes?"}
  smoke -->|yes| switch["Move visitors<br/>watch 10 minutes"]
  smoke -->|no| back["Roll back to blue"]
  switch -->|alarm or failed test| back
  switch -->|calm| done["Blue stops"]
```

1. **CI** runs lint, types, unit tests, a build, browser tests, a secrets scan, CodeQL and a Trivy scan of both images.
2. **Images** are built once per commit and tagged with its SHA. A critical or high finding stops the pipeline.
3. **Blue/green:** ECS starts the new version beside the old one. A smoke test runs against it on a private listener that visitors can't reach.
4. **The switch** moves all visitors at once. The smoke test runs again through CloudFront, and five alarms are watched for 10 minutes.
5. **Any failure rolls back** to the old version, which is still running. If staging is down, the deploy ends there and the next session uses the new images.

**Measured on live staging**

| What | Result |
| --- | --- |
| Rollback of a broken version, 22 December | the alarm fired after about 6 minutes, and the old version was fully back about 90 seconds later |
| Visitor requests during that rollback | 264 of 264 succeeded |
| A normal blue/green deploy, with the 10-minute watch | 14 min 46 s |
| Bringing staging up from a snapshot | 22 min |
| Automatic teardown | 16 min 33 s |

For the rollback test, a copy of the deploy script started a version that answered 503 to every request.

## Security

- **No AWS keys in GitHub.** Workflows get short-lived credentials through OIDC. There's a role each for planning, pushing images and running staging, and a permissions boundary limits them all.
- **Private by default.** The load balancer, app and database have no public address. On staging, the WAF lets in only the owner and the smoke test.
- **Least privilege per task.** Each task reads only its own secrets. The app's database user can't change the schema.
- **Locked-down containers:** non-root, read-only filesystem, no Linux capabilities, and ECS Exec (remote shell) switched off.
- **Generated secrets stay out of Terraform's state,** through write-only arguments.
- **Verified TLS to the database,** for both the app and migrations. CI proves that a wrong certificate is refused.
- **Uploads aren't trusted.** The server checks the stored file's real type and size, and removes its metadata, GPS location included.
- **Sign-in and forms:** login lockouts, sessions that can be revoked, per-address limits on enquiries, and a Content-Security-Policy.
- **Terraform plans are checked by a script.** Starting a session may only create and a teardown may only destroy. Repeating "up" may only change the WAF's address list. Anything else stops before AWS is touched.

## Cost

| | Cost | Basis |
| --- | --- | --- |
| Staging, per hour | about $0.165 | list prices in Sydney |
| Last session, 4.6 hours | about $0.76 | hours × rate; not yet compared with the bill |
| Always-on parts | a few dollars a month | estimate: mostly the state's KMS key (about $1), four secrets ($1.60) and stored images |
| Staging left on 24/7 | about $120 a month | estimate, plus the always-on parts |

**Staging takes itself down.** An hourly guard destroys it after 4 hours, or once the month's usage reaches $15, and always takes a database snapshot first. If GitHub fails, timers inside AWS stop the app and the database after 6 hours. On 22 December the guard did its job unattended and left nothing running.

The [cost table](infra/README.md#costs-rough-sydney) has every item.

## Decisions and trade-offs

| Decision | Why | What it costs |
| --- | --- | --- |
| Staging is created and destroyed per session | cents instead of about $120 a month | about 22 minutes to start, and no permanent demo |
| ECS's own blue/green, not CodeDeploy | AWS recommends it for ECS, and it needs no Lambda functions | a less familiar name |
| The build never reads the database | one image works in every environment | listings render on request, from cached data |
| One NAT gateway, one database, one app task | cost | no protection against losing a zone |
| No custom domain | no yearly cost for a portfolio project | a new address each session, and weaker email delivery |
| Migrations run before the switch | the old version keeps serving if one fails | every migration must work with both versions |

## Problems found and fixed on real AWS

None of these showed up locally. Each needed the real account.

- **The app restarted every few minutes.** Fargate sets `HOSTNAME`, so Next.js stopped listening on `127.0.0.1`, where the container health check looks. The load balancer still called it healthy. ([#36](https://github.com/MuhammadUzaif30/aurelia-estates/pull/36))
- **Every email was refused.** The policy used a tag condition that SES doesn't support for sending, though the IAM simulator had allowed it. It's now limited by sender address. ([#39](https://github.com/MuhammadUzaif30/aurelia-estates/pull/39))
- **The first launch stopped at 47 of 66 resources,** because of an apostrophe in a security group's description. ([#35](https://github.com/MuhammadUzaif30/aurelia-estates/pull/35))
- **The budget couldn't alert.** AWS credits counted as negative spending, so it read $0. ([#44](https://github.com/MuhammadUzaif30/aurelia-estates/pull/44))
- **The hourly guard never ran.** GitHub's schedule didn't fire once in a 2.4-hour session, so the guard now starts its own next run. ([#52](https://github.com/MuhammadUzaif30/aurelia-estates/pull/52))
- **The first automated teardown failed,** on a permission AWS checks only when the NAT gateway has already released its address. ([#54](https://github.com/MuhammadUzaif30/aurelia-estates/pull/54))

## Known limits

- **No custom domain.** Staging gets a new `*.cloudfront.net` address each session.
- **Email is in the SES sandbox,** so it reaches only verified addresses. It's sent from a Gmail address, which can land in spam.
- **Production is [documented](docs/PROD.md), not built.**
- **The smoke-test gate hasn't stopped a deploy live.** It has passed good versions, but the rollback test was caught earlier, by an alarm.
- **One app task.** With more, an admin's edit would reach only one task's cache at first. [The options](docs/DEVELOPMENT.md#running-more-than-one-app-task) are written down.
- **A form left open during a deploy** may fail when it's sent.
- **CloudFront reaches the load balancer over HTTP,** on a private connection inside AWS.

## Run it locally

You need Node.js 22 or newer, and Docker.

```bash
git clone https://github.com/MuhammadUzaif30/aurelia-estates.git
cd aurelia-estates
cp .env.example .env
npm install
npm run db:up                             # PostgreSQL in Docker, on port 5432; waits until it's ready
npm run db:migrate && npm run db:seed     # sample listings and a local admin
npm run dev                               # http://localhost:3000
```

The admin is at `/admin`: `admin@aurelia.local`, password `change-me-locally`. If port 5432 is taken, [use another one](docs/DEVELOPMENT.md#port-5432-already-taken).

**Uploads and email:** run `npm run aws:up`. It starts a local S3 and an email inbox at http://localhost:8005, with no account or token. Everything else works without it.

**Tests:** `npm test` runs the unit tests. The browser tests need [a few more steps](docs/DEVELOPMENT.md#browser-tests-on-a-new-machine). Docker, the full test suite, database settings and admin accounts are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) too.

## Screenshots

| | |
| --- | --- |
| ![A listing page with its title, price and photos](docs/images/listing-local.webp)<br/><sub>A listing. **Local.**</sub> | ![Property search with filters and listing cards](docs/images/properties-local.webp)<br/><sub>Search and filters. **Local.**</sub> |
| ![The admin dashboard with counts and latest enquiries](docs/images/admin-dashboard-local.webp)<br/><sub>Admin dashboard, sample data. **Local.**</sub> | ![The admin's table of listings](docs/images/admin-listings-local.webp)<br/><sub>Listings in the admin. **Local.**</sub> |
| ![The app's ECS service, active with one healthy task](docs/images/ecs-staging.webp)<br/><sub>The app on ECS, 17 December. **Live staging.**</sub> | ![A graph of requests with no errors](docs/images/requests-staging.webp)<br/><sub>Requests and errors, 22 December. **Live staging.**</sub> |
| ![GitHub Actions: a blue/green deploy that finished in 14 minutes 46 seconds](docs/images/deploy-staging.webp)<br/><sub>A blue/green deploy. **Live staging.**</sub> | ![GitHub Actions: the guard waits, checks, and destroys staging](docs/images/guard-staging.webp)<br/><sub>The guard's own teardown, 22 December. **Live staging.**</sub> |

<p>
  <img src="docs/images/home-mobile-staging.webp" width="240" alt="The home page on a phone">
  <img src="docs/images/listing-mobile-local.webp" width="240" alt="A listing on a phone">
</p>
<sub>On a phone: the home page on live staging, and a listing on the local app.</sub>

## Credits

- **Villa images, day and night:** generated with Google Flow, an AI image tool.
- **Home page photo on phones:** [Unsplash](https://images.unsplash.com/photo-1600585154340-be6161a56a0c), under the [Unsplash License](https://unsplash.com/license).
- **Listing, advisor and other photos:** [Unsplash](https://unsplash.com), under the same licence.
- **360° sample panoramas:** [Hotel Room](https://polyhaven.com/a/hotel_room) and [Lebombo](https://polyhaven.com/a/lebombo) by Greg Zaal, [Poly Haven](https://polyhaven.com/license), CC0.
- **Map:** [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://www.openmaptiles.org/), data from [OpenStreetMap](https://www.openstreetmap.org/copyright).
- **Typefaces:** Newsreader and Jost.

Built with Claude Code as a coding agent. I set the requirements, made the architecture and cost decisions, and tested it on live AWS.

The agency, its advisors and its listings are fictional. The portraits are stock photos, not the people named.

The build history and plans are in [docs/ROADMAP.md](docs/ROADMAP.md).
