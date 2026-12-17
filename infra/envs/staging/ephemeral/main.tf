# Staging pieces created for a work or demo session and destroyed afterwards: the network,
# the database, and the app on ECS behind a load balancer. CloudFront and HTTPS come in
# phase 8 PR 4. Bring it up and down as infra/README.md describes ("Staging sessions").
module "network" {
  source                   = "../../../modules/network"
  name                     = "aurelia-staging"
  cidr                     = "10.20.0.0/16"
  az_ids                   = ["apse2-az1", "apse2-az3"] # ap-southeast-2a and 2b in this account
  permissions_boundary_arn = "arn:aws:iam::${var.account_id}:policy/aurelia-ci-boundary"
}

# PostgreSQL 16 in the private database subnets; only the app's and the one-off tasks'
# security groups can connect.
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

  allowed_security_groups = {
    app   = module.app.app_security_group_id
    tools = module.app.tools_security_group_id
  }

  # Set only by infra/scripts/staging-down.sh, just before a destroy
  final_snapshot_suffix = var.final_snapshot_suffix
}

# ── What the persistent and shared stacks made, looked up by name ─────────────────────
data "aws_ecr_repository" "app" {
  name = "aurelia-app"
}

data "aws_ecr_repository" "tools" {
  name = "aurelia-tools"
}

data "aws_secretsmanager_secret" "app" {
  name = "aurelia/staging/app"
}

data "aws_secretsmanager_secret" "db" {
  for_each = toset(["app", "migrator"])
  name     = "aurelia/staging/db-${each.key}"
}

data "aws_secretsmanager_secret" "admin_bootstrap" {
  name = "aurelia/staging/admin-bootstrap"
}

data "aws_s3_bucket" "media" {
  bucket = "aurelia-media-staging-${var.account_id}-${var.region}"
}

# Warns (in the plan) if the images for image_tag were never pushed
check "images_exist" {
  data "aws_ecr_image" "app" {
    repository_name = data.aws_ecr_repository.app.name
    image_tag       = var.image_tag
  }

  assert {
    condition     = data.aws_ecr_image.app.image_digest != null
    error_message = "aurelia-app:${var.image_tag} isn't in ECR; push it first (the images workflow)."
  }
}

# ── The app on ECS Fargate behind a load balancer (HTTP, allowed address only) ────────
module "app" {
  source            = "../../../modules/ecs-app"
  name              = "aurelia-staging"
  region            = var.region
  vpc_id            = module.network.vpc_id
  public_subnet_ids = module.network.public_subnet_ids
  app_subnet_ids    = module.network.app_subnet_ids

  allowed_ingress_cidrs = [var.allowed_ingress_cidr]

  app_image   = "${data.aws_ecr_repository.app.repository_url}:${var.image_tag}"
  tools_image = "${data.aws_ecr_repository.tools.repository_url}:${var.image_tag}"
  ecr_repository_arns = {
    app   = data.aws_ecr_repository.app.arn
    tools = data.aws_ecr_repository.tools.arn
  }

  db = {
    host              = module.postgres.address
    port              = module.postgres.port
    name              = module.postgres.database_name
    security_group_id = module.postgres.security_group_id
  }

  secret_arns = {
    app             = data.aws_secretsmanager_secret.app.arn
    db_app          = data.aws_secretsmanager_secret.db["app"].arn
    db_migrator     = data.aws_secretsmanager_secret.db["migrator"].arn
    db_master       = module.postgres.master_user_secret_arn
    admin_bootstrap = data.aws_secretsmanager_secret.admin_bootstrap.arn
  }

  media_bucket = {
    name = data.aws_s3_bucket.media.id
    arn  = data.aws_s3_bucket.media.arn
  }

  permissions_boundary_arn = "arn:aws:iam::${var.account_id}:policy/aurelia-ci-boundary"
}
