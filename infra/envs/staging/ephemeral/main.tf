# Staging pieces created for a work or demo session and destroyed afterwards (infra-up /
# infra-down in phase 9). This PR: the network. Later PRs add RDS, ECS + ALB, CloudFront.
module "network" {
  source                   = "../../../modules/network"
  name                     = "aurelia-staging"
  cidr                     = "10.20.0.0/16"
  az_ids                   = ["apse2-az1", "apse2-az3"] # ap-southeast-2a and 2b in this account
  permissions_boundary_arn = "arn:aws:iam::${var.account_id}:policy/aurelia-ci-boundary"
}
