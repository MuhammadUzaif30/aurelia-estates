# Infrastructure (Terraform)

All stacks run in account `525954222038`, region `ap-southeast-2`. Each stack refuses any other account. State lives in `aurelia-tfstate-525954222038-ap-southeast-2`: KMS-encrypted, with S3-native locking.

| Stack | State key | What it holds | Lifetime |
| --- | --- | --- | --- |
| `bootstrap/` | `bootstrap/…` | state bucket and key, GitHub OIDC roles, budget and anomaly alerts | always on; the owner applies it |
| `envs/shared/` | `shared/…` | ECR: `aurelia-app` and `aurelia-tools`, shared by every environment (build once, promote) | always on |
| `envs/staging/persistent/` | `staging/persistent/…` | the staging media bucket | always on |
| `envs/staging/ephemeral/` | `staging/ephemeral/…` | VPC, subnets, NAT gateway, flow logs, PostgreSQL (RDS); later ECS + ALB, CloudFront | up only for work or demos |

Modules live in `modules/`: `network`, `ecr`, `media-bucket` and `postgres`.

## Applying

For now, the owner applies every stack locally with their `aws login` session:

```sh
terraform -chdir=infra/envs/shared init
terraform -chdir=infra/envs/shared plan -out=tfplan
terraform -chdir=infra/envs/shared apply tfplan
```

Apply in this order: `shared`, then `staging/persistent`, then `staging/ephemeral`.

To tear the network and database down after a session, run `terraform -chdir=infra/envs/staging/ephemeral destroy`. RDS keeps a final snapshot (`aurelia-staging-final-<created-at>`). To start the next session with that data, pass `-var restore_db_from_snapshot=<snapshot id>`. The always-on stacks keep their data.

In CI, every PR that touches `infra/` runs fmt, validate, tflint and checkov, then a plan of each environment stack with the read-only `aurelia-gha-plan` role. CI applies nothing yet. Applying from CI arrives with the `infra-up` / `infra-down` workflows (phase 9), through `aurelia-gha-apply`, whose permissions are added in `bootstrap/` first.

## Images

`.github/workflows/images.yml` builds the `runner` image (into `aurelia-app`) and the `tools` image (into `aurelia-tools`) after CI passes on `main`.
- **Tags:** the full commit SHA. Tags are immutable, so a SHA that's already pushed is skipped.
- **Who pushes:** the `aurelia-gha-apply` role. Its ECR permissions (`bootstrap/ecr_push.tf`) cover only pushing to those two repositories and reading back their images and scan results. It can't pull, delete or change repository settings.
- **Scan on push:** the workflow waits for each scan to finish, then writes the findings by severity and the compressed image sizes into the run's summary.
- **Manual run:** `gh workflow run images.yml --ref main`.

To push by hand with your own `aws login` session (for example before the workflow exists on `main`):

```sh
SHA=$(git rev-parse HEAD)   # a clean checkout of the commit you want
REG=525954222038.dkr.ecr.ap-southeast-2.amazonaws.com
aws ecr get-login-password --region ap-southeast-2 | docker login --username AWS --password-stdin "$REG"
for t in runner:aurelia-app tools:aurelia-tools; do
  docker buildx build --platform linux/amd64 --provenance=false --sbom=false \
    --target "${t%%:*}" -t "$REG/${t##*:}:$SHA" --push .
done
aws ecr describe-image-scan-findings --region ap-southeast-2 --repository-name aurelia-app --image-id imageTag="$SHA" \
  --query 'imageScanFindings.findingSeverityCounts'
```

## Costs (rough, Sydney)

| Item | While up | Notes |
| --- | --- | --- |
| NAT gateway | about $0.06 an hour (about $43 a month) plus data | the main reason the network is ephemeral |
| NAT public IPv4 address | about $0.005 an hour | |
| Flow logs | cents | rejected traffic only, kept 14 days |
| ECR | about $0.10 per GB-month | 20 images kept per repository |
| Media bucket | cents | old versions kept 30 days; unfinished uploads deleted after 1 day |
| RDS `db.t4g.micro` (PostgreSQL 16, single-AZ) | $0.025 an hour | AWS Pricing API, Sydney |
| RDS storage, 20 GB gp3 | $0.0038 an hour ($2.76 a month) | $0.138 per GB-month |
| Database credentials secret | $0.0005 an hour ($0.40 a month) | removed with the instance |
| Final snapshot after each destroy | about $0.095 per GB-month of data | a few cents for staging's data; delete old ones |

**The database:** about **$0.03 an hour** while up ($21 a month if left on 24/7). Performance Insights (7 days) and the 7-day automated backups are within the free allowance.

**With the network:** the ephemeral stack costs about **$0.09 an hour**, roughly $0.06 for the NAT gateway plus $0.03 for the database, or about $65 a month if never destroyed.

## Rules

- **Every IAM role a stack creates carries the `aurelia-ci-boundary` permissions boundary.**
- **Resources are only ever created with `Project=aurelia` tags** (provider `default_tags`).
- **Never import, change or destroy the account's existing EC2 instances or its default VPC.** The boundary blocks CI from touching untagged instances.
