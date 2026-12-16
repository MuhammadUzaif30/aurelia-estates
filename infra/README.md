# Infrastructure (Terraform)

All stacks run in account `525954222038`, region `ap-southeast-2`. Each stack refuses any other account. State lives in `aurelia-tfstate-525954222038-ap-southeast-2`: KMS-encrypted, with S3-native locking.

| Stack | State key | What it holds | Lifetime |
| --- | --- | --- | --- |
| `bootstrap/` | `bootstrap/…` | state bucket and key, GitHub OIDC roles, budget and anomaly alerts | always on; the owner applies it |
| `envs/shared/` | `shared/…` | ECR: `aurelia-app` and `aurelia-tools`, shared by every environment (build once, promote) | always on |
| `envs/staging/persistent/` | `staging/persistent/…` | the staging media bucket | always on |
| `envs/staging/ephemeral/` | `staging/ephemeral/…` | VPC, subnets, NAT gateway, flow logs; later RDS, ECS + ALB, CloudFront | up only for work or demos |

Modules live in `modules/`: `network`, `ecr` and `media-bucket`.

## Applying

For now, the owner applies every stack locally with their `aws login` session:

```sh
terraform -chdir=infra/envs/shared init
terraform -chdir=infra/envs/shared plan -out=tfplan
terraform -chdir=infra/envs/shared apply tfplan
```

Apply in this order: `shared`, then `staging/persistent`, then `staging/ephemeral`.

To tear the network down after a session, run `terraform -chdir=infra/envs/staging/ephemeral destroy`. The always-on stacks keep their data.

In CI, every PR that touches `infra/` runs fmt, validate, tflint and checkov, then a plan of each environment stack with the read-only `aurelia-gha-plan` role. CI applies nothing yet. Applying from CI arrives with the `infra-up` / `infra-down` workflows (phase 9), through `aurelia-gha-apply`, whose permissions are added in `bootstrap/` first.

## Costs (rough, Sydney)

| Item | While up | Notes |
| --- | --- | --- |
| NAT gateway | about $0.06 an hour (about $43 a month) plus data | the main reason the network is ephemeral |
| NAT public IPv4 address | about $0.005 an hour | |
| Flow logs | cents | rejected traffic only, kept 14 days |
| ECR | about $0.10 per GB-month | 20 images kept per repository |
| Media bucket | cents | old versions kept 30 days; unfinished uploads deleted after 1 day |

## Rules

- **Every IAM role a stack creates carries the `aurelia-ci-boundary` permissions boundary.**
- **Resources are only ever created with `Project=aurelia` tags** (provider `default_tags`).
- **Never import, change or destroy the account's existing EC2 instances or its default VPC.** The boundary blocks CI from touching untagged instances.
