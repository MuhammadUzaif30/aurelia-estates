# The app as an ECS Fargate service behind the load balancer, plus one-off task
# definitions run by infra/scripts/ecs-run.sh: db-setup (database users, as the RDS
# master), migrate (as the migrator), admin-bootstrap (the first admin, as the app user)
# and smoke (checks the running site).
# Every container runs as uid 1000 with a read-only root and no Linux capabilities;
# ECS Exec stays off, so nobody can open a shell in a task.

locals {
  # secret = { arn, key }: ECS reads that JSON key of the secret into the variable
  app_secrets = {
    SESSION_SECRET = { arn = var.secret_arns.app, key = "SESSION_SECRET" }
    IP_HASH_SALT   = { arn = var.secret_arns.app, key = "IP_HASH_SALT" }
  }
  as_app_user = {
    DB_USER     = { arn = var.secret_arns.db_app, key = "username" }
    DB_PASSWORD = { arn = var.secret_arns.db_app, key = "password" }
  }

  # Every task: the database, and the settings the app's startup check (parseEnv) needs.
  # admin-bootstrap runs that check too, so it gets SITE_URL and APP_ENV as well.
  db_env = {
    DB_HOST = var.db.host
    DB_PORT = tostring(var.db.port)
    DB_NAME = var.db.name
    # DB_TLS_CA is set by both images (the RDS CA bundle)
    AWS_REGION = var.region
    NODE_ENV   = "production"
    # staging: the startup check warns instead of refusing to start if delivery isn't
    # ready. Unset would mean production. Never "local" on AWS.
    APP_ENV  = "staging"
    SITE_URL = var.site_url
  }

  families = {
    app = {
      image   = "app"
      command = null
      # key = null: the whole value of an SSM parameter
      secrets = merge(local.app_secrets, local.as_app_user, {
        SES_FROM             = { arn = var.email.from_parameter_arn, key = null }
        ENQUIRY_NOTIFY_EMAIL = { arn = var.email.notify_parameter_arn, key = null }
      })
      environment = merge(local.db_env, {
        # Fargate sets HOSTNAME to the task's own host name, overriding the image's 0.0.0.0,
        # and Next.js listens on HOSTNAME: without this it binds only to the task's network
        # address, so the container health check (127.0.0.1) fails and ECS keeps replacing it
        HOSTNAME         = "0.0.0.0"
        TRUST_PROXY_HOPS = "2" # CloudFront, then the load balancer
        S3_BUCKET        = var.media_bucket.name
        S3_PUBLIC_URL    = var.media_public_url
        LOG_LEVEL        = "info"
      })
    }
    db-setup = {
      image   = "tools"
      command = ["tsx", "scripts/db-setup.ts"]
      secrets = {
        DB_USER              = { arn = var.secret_arns.db_master, key = "username" }
        DB_PASSWORD          = { arn = var.secret_arns.db_master, key = "password" }
        APP_DB_USER          = { arn = var.secret_arns.db_app, key = "username" }
        APP_DB_PASSWORD      = { arn = var.secret_arns.db_app, key = "password" }
        MIGRATOR_DB_USER     = { arn = var.secret_arns.db_migrator, key = "username" }
        MIGRATOR_DB_PASSWORD = { arn = var.secret_arns.db_migrator, key = "password" }
      }
      environment = local.db_env
    }
    migrate = {
      image   = "tools"
      command = ["prisma", "migrate", "deploy"]
      secrets = {
        DB_USER     = { arn = var.secret_arns.db_migrator, key = "username" }
        DB_PASSWORD = { arn = var.secret_arns.db_migrator, key = "password" }
      }
      environment = merge(local.db_env, { CHECKPOINT_DISABLE = "1" })
    }
    admin-bootstrap = {
      image   = "tools"
      command = ["tsx", "scripts/admin-bootstrap.ts"]
      secrets = merge(local.app_secrets, local.as_app_user, {
        SEED_ADMIN_EMAIL    = { arn = var.secret_arns.admin_bootstrap, key = "SEED_ADMIN_EMAIL" }
        SEED_ADMIN_PASSWORD = { arn = var.secret_arns.admin_bootstrap, key = "SEED_ADMIN_PASSWORD" }
      })
      environment = local.db_env
    }
    # Read-only requests to the public site (scripts/smoke.ts): no secrets, no database
    smoke = {
      image       = "tools"
      command     = ["tsx", "scripts/smoke.ts"]
      secrets     = {}
      environment = { SITE_URL = var.site_url, NODE_ENV = "production" }
    }
  }

  images = { app = var.app_image, tools = var.tools_image }

  # Writable paths under the read-only root; the images declare them as VOLUMEs so
  # Fargate's task volumes start owned by uid 1000 (see the Dockerfile)
  writable = {
    app   = { next-cache = "/app/.next/cache", route-cache = "/app/.next/server/route-cache", tmp = "/tmp" }
    tools = { tmp = "/tmp" }
  }
}

resource "aws_cloudwatch_log_group" "this" {
  #checkov:skip=CKV_AWS_158:CloudWatch's default encryption is enough for app logs, which hold no secrets
  #checkov:skip=CKV_AWS_338:Kept 14 days on purpose; staging is short-lived
  name              = "/ecs/${var.name}"
  retention_in_days = var.log_retention_days
}

resource "aws_ecs_cluster" "this" {
  #checkov:skip=CKV_AWS_65:Container Insights metrics are billed; the ALB, service and RDS metrics are enough for staging (prod: on)
  name = var.name

  setting {
    name  = "containerInsights"
    value = "disabled" # its metrics are billed; the ALB and RDS metrics cover staging
  }
}

resource "aws_ecs_task_definition" "this" {
  for_each                 = local.families
  family                   = "${var.name}-${each.key}"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = each.key == "app" ? var.app_cpu : 256
  memory                   = each.key == "app" ? var.app_memory : 1024
  execution_role_arn       = aws_iam_role.execution[each.key].arn
  task_role_arn            = each.key == "app" ? aws_iam_role.app_task.arn : null

  runtime_platform {
    operating_system_family = "LINUX"
    cpu_architecture        = "X86_64"
  }

  dynamic "volume" {
    for_each = local.writable[each.value.image]
    content {
      name = volume.key
    }
  }

  container_definitions = jsonencode([{
    name      = each.key
    image     = local.images[each.value.image]
    essential = true
    command   = each.value.command
    user      = "1000:1000"

    # Written as ECS stores it (empty lists included, hostPort spelled out), so a plan
    # shows only real changes instead of replacing every task definition each time
    readonlyRootFilesystem = true
    linuxParameters = {
      capabilities       = { add = [], drop = ["ALL"] }
      initProcessEnabled = true
    }
    systemControls = []
    volumesFrom    = []
    mountPoints = [for vol, path in local.writable[each.value.image] : {
      sourceVolume  = vol
      containerPath = path
      readOnly      = false
    }]

    portMappings = each.key == "app" ? [{ containerPort = 3000, hostPort = 3000, protocol = "tcp" }] : []
    healthCheck = each.key == "app" ? {
      command     = ["CMD", "node", "-e", "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
      interval    = 15
      timeout     = 5
      retries     = 3
      startPeriod = 30
    } : null
    stopTimeout = 30

    environment = [for k, v in each.value.environment : { name = k, value = v }]
    secrets = [for k, s in each.value.secrets : {
      name      = k
      valueFrom = s.key == null ? s.arn : "${s.arn}:${s.key}::"
    }]

    logConfiguration = {
      logDriver = "awslogs"
      options = {
        awslogs-group         = aws_cloudwatch_log_group.this.name
        awslogs-region        = var.region
        awslogs-stream-prefix = each.key
      }
    }
  }])
}

resource "aws_ecs_service" "app" {
  name                   = "app"
  cluster                = aws_ecs_cluster.this.id
  task_definition        = aws_ecs_task_definition.this["app"].arn
  desired_count          = var.app_desired_count
  launch_type            = "FARGATE"
  platform_version       = "LATEST"
  enable_execute_command = false
  propagate_tags         = "SERVICE"

  health_check_grace_period_seconds  = 60
  deployment_minimum_healthy_percent = 100
  deployment_maximum_percent         = 200

  # Blue/green: the new version starts beside the old one and gets visitors only once it's
  # ready. .github/workflows/deploy-staging.yml passes its own settings with each deploy (a
  # pause for the smoke test, bake time, alarms); these are for the first start, when there
  # is nothing to compare with. No circuit breaker: AWS documents it for rolling deploys
  # only, and the pipeline has its own time limits.
  deployment_configuration {
    strategy             = "BLUE_GREEN"
    bake_time_in_minutes = 0
  }

  network_configuration {
    subnets          = var.app_subnet_ids
    security_groups  = [aws_security_group.app.id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.app["blue"].arn
    container_name   = "app"
    container_port   = 3000

    advanced_configuration {
      alternate_target_group_arn = aws_lb_target_group.app["green"].arn
      production_listener_rule   = aws_lb_listener_rule.app["production"].arn
      test_listener_rule         = aws_lb_listener_rule.app["test"].arn
      role_arn                   = aws_iam_role.load_balancer.arn
    }
  }

  # Apply returns once the service is stable (or fails), so a bad image shows up at once
  wait_for_steady_state = true

  # The pipeline decides which version runs and how it's rolled out. Without this, the next
  # apply would undo a deploy.
  lifecycle {
    ignore_changes = [task_definition, load_balancer, deployment_configuration, alarms]
  }

  depends_on = [
    aws_lb_listener_rule.app,
    aws_iam_role_policy.execution,
    aws_iam_role_policy_attachment.load_balancer, # kept until the service is gone, too
  ]
}
