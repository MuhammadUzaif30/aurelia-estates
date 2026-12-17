# Staging/prod PostgreSQL on RDS. Private subnets only, encrypted, backed up, and the
# master password is generated and kept by RDS in Secrets Manager: it never appears in
# the repository, in Terraform state, or in any output.

resource "aws_db_subnet_group" "this" {
  name       = var.name
  subnet_ids = var.db_subnet_ids
}

resource "aws_security_group" "db" {
  name = "${var.name}-db"
  # EC2 refuses some characters in descriptions (an apostrophe, for one); keep to a-z, 0-9 and . _-:/()#,@[]+=&;{}!$*
  description = "PostgreSQL: only from the app and one-off task security groups"
  vpc_id      = var.vpc_id
  tags        = { Name = "${var.name}-db" }
}

resource "aws_vpc_security_group_ingress_rule" "from_app" {
  for_each                     = var.allowed_security_groups
  security_group_id            = aws_security_group.db.id
  referenced_security_group_id = each.value
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
  description                  = "PostgreSQL from ${each.key}"
}
# No egress rules: the database never starts connections

resource "aws_db_parameter_group" "this" {
  name        = "${var.name}-pg${var.engine_version}"
  family      = "postgres${var.engine_version}"
  description = "Aurelia PostgreSQL ${var.engine_version}"

  # TLS for every connection
  parameter {
    name  = "rds.force_ssl"
    value = "1"
    # AWS records it as pending-reboot; matching that avoids a change on every plan. A new
    # instance starts with it anyway.
    apply_method = "pending-reboot"
  }

  # Log statements slower than 1 s, plus connections, to the 14-day log group
  parameter {
    name  = "log_min_duration_statement"
    value = "1000"
  }

  parameter {
    name  = "log_connections"
    value = "1"
  }

  lifecycle {
    create_before_destroy = true
  }
}

# Created up front so RDS's exported logs expire (RDS would otherwise create them with
# no expiry)
resource "aws_cloudwatch_log_group" "postgresql" {
  #checkov:skip=CKV_AWS_158:CloudWatch's default encryption is enough for database logs here
  #checkov:skip=CKV_AWS_338:Kept 14 days on purpose; staging is short-lived
  name              = "/aws/rds/instance/${var.name}/postgresql"
  retention_in_days = var.log_retention_days
}

resource "aws_cloudwatch_log_group" "upgrade" {
  #checkov:skip=CKV_AWS_158:CloudWatch's default encryption is enough for upgrade logs
  #checkov:skip=CKV_AWS_338:Kept 14 days on purpose; staging is short-lived
  name              = "/aws/rds/instance/${var.name}/upgrade"
  retention_in_days = var.log_retention_days
}

resource "aws_db_instance" "this" {
  #checkov:skip=CKV_AWS_118:Enhanced monitoring adds a role and per-second metrics cost; CloudWatch's standard RDS metrics (and alarms in phase 8e) are enough for staging
  #checkov:skip=CKV_AWS_157:Multi-AZ doubles the instance cost; off in staging by choice, a variable for prod
  #checkov:skip=CKV_AWS_293:Deletion protection is a variable: off in staging so the ephemeral stack can be destroyed (a final snapshot is always taken), on in prod
  #checkov:skip=CKV_AWS_354:Storage, snapshots and Performance Insights use the AWS-managed aws/rds key; a customer key (about $1 a month, kept in the persistent stack so final snapshots stay readable) can come with prod
  #checkov:skip=CKV2_AWS_30:Query logging covers slow statements (log_min_duration_statement) and connections; logging every statement isn't wanted
  identifier = var.name

  engine                     = "postgres"
  engine_version             = var.engine_version
  auto_minor_version_upgrade = true
  instance_class             = var.instance_class
  parameter_group_name       = aws_db_parameter_group.this.name
  ca_cert_identifier         = "rds-ca-rsa2048-g1"

  db_name                             = var.restore_from_snapshot == null ? var.database_name : null
  username                            = var.restore_from_snapshot == null ? var.master_username : null
  manage_master_user_password         = true # RDS generates it and stores it in Secrets Manager
  snapshot_identifier                 = var.restore_from_snapshot
  iam_database_authentication_enabled = true

  storage_type          = "gp3"
  allocated_storage     = var.allocated_storage_gb
  max_allocated_storage = var.max_allocated_storage_gb
  storage_encrypted     = true # AWS-managed aws/rds key (see the PR notes)

  db_subnet_group_name   = aws_db_subnet_group.this.name
  vpc_security_group_ids = [aws_security_group.db.id]
  publicly_accessible    = false
  multi_az               = var.multi_az
  port                   = 5432

  backup_retention_period  = var.backup_retention_days
  backup_window            = "16:00-16:30" # 02:00-02:30 in Sydney (AEST)
  maintenance_window       = "sun:17:00-sun:17:30"
  copy_tags_to_snapshot    = true
  delete_automated_backups = true
  deletion_protection      = var.deletion_protection

  # Every destroy keeps a final snapshot, named by the time of that destroy (see
  # final_snapshot_suffix), so repeated destroys never collide. Without a suffix the
  # destroy stops at this instance with an error and deletes nothing here.
  skip_final_snapshot       = false
  final_snapshot_identifier = var.final_snapshot_suffix == null ? null : "${var.name}-final-${var.final_snapshot_suffix}"

  performance_insights_enabled          = true
  performance_insights_retention_period = 7 # the free tier

  enabled_cloudwatch_logs_exports = ["postgresql", "upgrade"]
  apply_immediately               = true

  lifecycle {
    # The snapshot it was restored from matters only at creation
    ignore_changes = [snapshot_identifier]
  }

  depends_on = [aws_cloudwatch_log_group.postgresql, aws_cloudwatch_log_group.upgrade]
}
