# Staging pieces created for a work or demo session and destroyed afterwards (infra-up /
# infra-down in phase 9). This PR: the network. Later PRs add RDS, ECS + ALB, CloudFront.
module "network" {
  source                   = "../../../modules/network"
  name                     = "aurelia-staging"
  cidr                     = "10.20.0.0/16"
  az_ids                   = ["apse2-az1", "apse2-az3"] # ap-southeast-2a and 2b in this account
  permissions_boundary_arn = "arn:aws:iam::${var.account_id}:policy/aurelia-ci-boundary"
}

# PostgreSQL 16 in the private database subnets. Nothing can connect yet: the app's
# security group arrives with ECS in phase 8 PR 3 and is added to allowed_security_group_ids.
module "postgres" {
  source        = "../../../modules/postgres"
  name          = "aurelia-staging"
  vpc_id        = module.network.vpc_id
  db_subnet_ids = module.network.db_subnet_ids

  instance_class        = "db.t4g.micro"
  allocated_storage_gb  = 20
  backup_retention_days = 7
  multi_az              = false
  deletion_protection   = false # ephemeral; a final snapshot is taken on every destroy

  # To bring back the last session's data, set this to that session's final snapshot
  restore_from_snapshot = var.restore_db_from_snapshot
}
