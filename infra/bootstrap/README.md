# Bootstrap stack

This is the always-on foundation the other stacks build on.
- **Terraform state:** a versioned, KMS-encrypted S3 bucket with S3-native locking.
- **CI access to AWS without keys:** the GitHub OIDC provider, a read-only `aurelia-gha-plan` role, an `aurelia-gha-apply` role that only pushes images, and an `aurelia-gha-staging` role for the ephemeral stack. All sit under the `aurelia-ci-boundary` permissions boundary.
- **Cost alarms:** the `aurelia-monthly` budget and a cost anomaly monitor.

It runs in the account set by `account_id` in `variables.tf` (`allowed_account_ids` refuses any other), region `ap-southeast-2`. It costs about $1–2 a month, mostly the KMS key.

**Only the owner applies this stack, from their own machine.** It creates the roles CI uses, so CI can't apply it, and the boundary forbids CI from changing them.

## Credentials

The stack uses your `aws login` session (the provider's normal credential chain). No access keys exist anywhere.

```sh
aws sts get-caller-identity   # must show the account_id in variables.tf
```

## First apply (local state)

```sh
cd infra/bootstrap
cp terraform.tfvars.example terraform.tfvars   # git-ignored; set alert_email
terraform init
terraform plan -out=bootstrap.tfplan           # review it
terraform apply bootstrap.tfplan
```

Then confirm the subscription email AWS sends to `alert_email`.

## After the first apply: move the state into the bucket

Done on 2026-12-17: the state is at `s3://aurelia-tfstate-<account ID>-ap-southeast-2/bootstrap/terraform.tfstate`, and `backend.tf` is committed. For the record (or to rebuild elsewhere):

1. Add `backend.tf`:

   ```hcl
   terraform {
     backend "s3" {
       bucket       = "aurelia-tfstate-<account ID>-ap-southeast-2"
       key          = "bootstrap/terraform.tfstate"
       region       = "ap-southeast-2"
       encrypt      = true
       use_lockfile = true
     }
   }
   ```

2. Run `terraform init -migrate-state` and answer `yes`.
3. Delete the local `terraform.tfstate*` files. They are git-ignored, but they hold the state in plain text.

## GitHub repository variables

These are set from `terraform output`. None of them is a secret.

| Variable | Output |
| --- | --- |
| `AWS_REGION` | `region` |
| `TF_STATE_BUCKET` | `state_bucket` |
| `AWS_PLAN_ROLE_ARN` | `plan_role_arn` |
| `AWS_APPLY_ROLE_ARN` | `apply_role_arn` |

## Guard rails in the boundary

- **CI roles can only create roles named `aurelia-*`,** and only with this same boundary attached.
- **CI can never:**
  - change the boundary, the OIDC provider or the two CI roles;
  - delete or loosen the state bucket or its key;
  - create IAM users or access keys;
  - touch AWS Organizations.
- **EC2 instances not tagged `Project=aurelia` can't be stopped, terminated, re-tagged or modified.** The account has instances that belong to other work.

## Who can assume the roles

GitHub sends this repository's subject in its immutable form, `repo:MuhammadUzaif30@264108234/aurelia-estates@1495231872:…` (owner and repository IDs), and the trust policies match exactly that.


| Role | Trusted GitHub subjects |
| --- | --- |
| `aurelia-gha-plan` | pull requests and `main` |
| `aurelia-gha-apply` | `main` only; never a pull request or an environment |
| `aurelia-gha-staging` | the `staging` environment, which accepts only `main` |

The `oidc` job in `terraform.yml` checks the first two on every same-repository pull request. The `AWS whoami` workflow (run by hand from main) assumes the same two.
