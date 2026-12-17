# Staging pieces created for a work or demo session and destroyed afterwards: the network,
# the database, the app on ECS behind an internal load balancer, and the site's CloudFront
# distribution and WAF. Bring it up and down as infra/README.md describes ("Staging sessions").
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

# The media distribution's address (persistent stack)
data "aws_ssm_parameter" "media_public_url" {
  name = "/aurelia/staging/media-public-url"
}

# The only source the internal load balancer accepts
data "aws_ec2_managed_prefix_list" "cloudfront" {
  name = "com.amazonaws.global.cloudfront.origin-facing"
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

# ── The site: CloudFront and its WAF, then the internal load balancer ─────────────────
# Only with a custom site domain (off by default)
module "site_certificate" {
  source = "../../../modules/cdn-certificate"
  count  = var.site_domain == null ? 0 : 1
  providers = {
    aws = aws.us_east_1
  }

  domain_name     = var.site_domain
  route53_zone_id = var.route53_zone_id
}

module "site_cdn" {
  source = "../../../modules/site-cdn"
  providers = {
    aws           = aws
    aws.us_east_1 = aws.us_east_1
  }

  name         = "aurelia-staging"
  alb_arn      = module.app.alb_arn
  alb_dns_name = module.app.alb_dns_name
  # The owner, and the VPC itself: the smoke test runs as an ECS task (ecs-run.sh smoke)
  allowed_ingress_cidrs = [var.allowed_ingress_cidr, "${module.network.nat_public_ip}/32"]
  custom_domain         = var.site_domain
  certificate_arn       = one(module.site_certificate[*].certificate_arn)
  route53_zone_id       = var.route53_zone_id
}

# The media bucket's CORS rule names this session's site, so it lives here: uploads (POST)
# and the 360° viewer's texture loads (GET, HEAD). Removed with the session.
resource "aws_s3_bucket_cors_configuration" "media" {
  bucket = data.aws_s3_bucket.media.id

  cors_rule {
    allowed_origins = [module.site_cdn.site_url]
    allowed_methods = ["GET", "HEAD", "POST"]
    allowed_headers = ["*"]
    expose_headers  = ["ETag"]
    max_age_seconds = 3000
  }
}

# The email addresses reach the app as task secrets from SSM, so they never appear in a task
# definition or a plan. Encrypted with the account's default aws/ssm key.
resource "aws_ssm_parameter" "ses_from" {
  #checkov:skip=CKV_AWS_337:The default aws/ssm key is enough for an email address; a customer key would cost $1 a month for nothing
  name        = "/aurelia/staging/ses-from"
  description = "SES_FROM for the app"
  type        = "SecureString"
  value       = "Aurelia Estates <${var.ses_from}>"
}

resource "aws_ssm_parameter" "enquiry_notify_email" {
  #checkov:skip=CKV_AWS_337:The default aws/ssm key is enough for an email address; a customer key would cost $1 a month for nothing
  name        = "/aurelia/staging/enquiry-notify-email"
  description = "ENQUIRY_NOTIFY_EMAIL for the app"
  type        = "SecureString"
  value       = var.enquiry_notify_email
}

# ── The app on ECS Fargate behind the internal load balancer ─────────────────────────
module "app" {
  source         = "../../../modules/ecs-app"
  name           = "aurelia-staging"
  region         = var.region
  vpc_id         = module.network.vpc_id
  alb_subnet_ids = module.network.app_subnet_ids
  app_subnet_ids = module.network.app_subnet_ids

  cloudfront_prefix_list_id = data.aws_ec2_managed_prefix_list.cloudfront.id
  site_url                  = module.site_cdn.site_url
  media_public_url          = data.aws_ssm_parameter.media_public_url.insecure_value
  email = {
    from_address = var.ses_from
    # Made by the persistent stack (alerts.tf there)
    configuration_set_arn = "arn:aws:ses:${var.region}:${var.account_id}:configuration-set/aurelia-staging"
    from_parameter_arn    = aws_ssm_parameter.ses_from.arn
    notify_parameter_arn  = aws_ssm_parameter.enquiry_notify_email.arn
  }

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

# ── Alarms and the dashboard ─────────────────────────────────────────────────────────
# The persistent stack's topic, so its email subscription is confirmed only once
data "aws_sns_topic" "alerts" {
  name = "aurelia-staging-alerts"
}

module "monitoring" {
  source                    = "../../../modules/monitoring"
  name                      = "aurelia-staging"
  region                    = var.region
  alert_topic_arn           = data.aws_sns_topic.alerts.arn
  alb_arn_suffix            = module.app.alb_arn_suffix
  target_group_arn_suffixes = module.app.target_group_arn_suffixes
  cluster_name              = module.app.cluster_name
  service_name              = module.app.service_name
  log_group_name            = module.app.log_group_name
  db_instance_identifier    = module.postgres.identifier
  web_acl_name              = module.site_cdn.web_acl_name
  distribution_id           = module.site_cdn.distribution_id
}

# ── In case the teardown guard never runs: scale down after 6 hours, delete nothing ───
module "backup_timer" {
  source                   = "../../../modules/backup-timer"
  name                     = "aurelia-staging"
  region                   = var.region
  cluster_name             = module.app.cluster_name
  service_name             = module.app.service_name
  db_instance_identifier   = module.postgres.identifier
  permissions_boundary_arn = "arn:aws:iam::${var.account_id}:policy/aurelia-ci-boundary"
}
