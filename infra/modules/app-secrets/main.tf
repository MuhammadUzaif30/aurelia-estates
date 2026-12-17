# The app's secrets. Generated values are ephemeral and sent through write-only arguments,
# so they never appear in a plan, in Terraform state or in any output. The admin bootstrap
# secret is created empty: the owner sets it with the CLI (see infra/README.md).

locals {
  db_users = {
    app      = "aurelia_app"      # the app: reads and writes data only
    migrator = "aurelia_migrator" # owns the schema and runs migrations
  }
}

ephemeral "random_password" "session_secret" {
  length  = 64
  special = false
}

ephemeral "random_password" "ip_hash_salt" {
  length  = 32
  special = false
}

ephemeral "random_password" "db" {
  for_each = local.db_users
  length   = 40
  special  = false
}

# ── SESSION_SECRET and IP_HASH_SALT ──────────────────────────────────────────────────
resource "aws_secretsmanager_secret" "app" {
  #checkov:skip=CKV_AWS_149:The AWS-managed aws/secretsmanager key: ECS reads it without key grants; a customer key can come with prod
  #checkov:skip=CKV2_AWS_57:Rotated by raising generated_version (sessions are then signed out); no rotation Lambda for staging
  name                    = "${var.name_prefix}/app"
  description             = "SESSION_SECRET and IP_HASH_SALT for the app"
  recovery_window_in_days = var.recovery_window_days
}

resource "aws_secretsmanager_secret_version" "app" {
  secret_id = aws_secretsmanager_secret.app.id
  secret_string_wo = jsonencode({
    SESSION_SECRET = ephemeral.random_password.session_secret.result
    IP_HASH_SALT   = ephemeral.random_password.ip_hash_salt.result
  })
  secret_string_wo_version = var.generated_version
}

# ── Database users (created in the database by the db-setup task) ────────────────────
resource "aws_secretsmanager_secret" "db" {
  #checkov:skip=CKV_AWS_149:The AWS-managed aws/secretsmanager key: ECS reads it without key grants; a customer key can come with prod
  #checkov:skip=CKV2_AWS_57:Rotated by raising generated_version and re-running db-setup; no rotation Lambda for staging
  for_each                = local.db_users
  name                    = "${var.name_prefix}/db-${each.key}"
  description             = "PostgreSQL user ${each.value}"
  recovery_window_in_days = var.recovery_window_days
}

resource "aws_secretsmanager_secret_version" "db" {
  for_each  = local.db_users
  secret_id = aws_secretsmanager_secret.db[each.key].id
  secret_string_wo = jsonencode({
    username = each.value
    password = ephemeral.random_password.db[each.key].result
  })
  secret_string_wo_version = var.generated_version
}

# ── First admin (set by the owner, never by Terraform) ────────────────────────────────
resource "aws_secretsmanager_secret" "admin_bootstrap" {
  #checkov:skip=CKV_AWS_149:The AWS-managed aws/secretsmanager key: ECS reads it without key grants; a customer key can come with prod
  #checkov:skip=CKV2_AWS_57:A one-time bootstrap credential; the admin changes the password after the first sign-in
  name                    = "${var.name_prefix}/admin-bootstrap"
  description             = "SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD for admin:bootstrap; value set by the owner with the CLI"
  recovery_window_in_days = var.recovery_window_days
}
