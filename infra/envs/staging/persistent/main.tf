# Staging pieces that stay up between sessions (a few dollars a month): the media bucket and
# its CloudFront distribution, the app's secrets, the SES sender identity, the alert topics
# (alerts.tf) and the account's audit trail. They outlive
# the database (a restored snapshot keeps its users, their passwords and its media URLs).
module "media" {
  source                = "../../../modules/media-bucket"
  bucket_name           = "aurelia-media-staging-${var.account_id}-${var.region}"
  cdn_distribution_arns = [module.media_cdn.distribution_arn]
}

# Only with a custom media domain (off by default)
module "media_certificate" {
  source = "../../../modules/cdn-certificate"
  count  = var.media_domain == null ? 0 : 1
  providers = {
    aws = aws.us_east_1
  }

  domain_name     = var.media_domain
  route53_zone_id = var.route53_zone_id
}

module "media_cdn" {
  source                      = "../../../modules/media-cdn"
  name                        = "aurelia-staging"
  bucket_regional_domain_name = module.media.bucket_regional_domain_name
  custom_domain               = var.media_domain
  certificate_arn             = one(module.media_certificate[*].certificate_arn)
  route53_zone_id             = var.route53_zone_id
}

# The ephemeral stack reads S3_PUBLIC_URL from here (an address, not a secret)
resource "aws_ssm_parameter" "media_public_url" {
  #checkov:skip=CKV2_AWS_34:A public URL, not a secret: a plain String needs no KMS key
  name           = "/aurelia/staging/media-public-url"
  description    = "S3_PUBLIC_URL: the media distribution's https address"
  type           = "String"
  insecure_value = module.media_cdn.public_url
}

# The whole account's audit log, not only staging's: one multi-region trail is enough
module "audit_trail" {
  source      = "../../../modules/audit-trail"
  name        = "aurelia-account"
  bucket_name = "aurelia-cloudtrail-${var.account_id}-${var.region}"
  region      = var.region
  account_id  = var.account_id
}

module "secrets" {
  source      = "../../../modules/app-secrets"
  name_prefix = "aurelia/staging"
}

# SES in Sydney. The account is in the SES sandbox: mail goes only to verified addresses, so
# the enquiry recipient is verified too (one identity when it's the same address). AWS
# emails each address a link to click before it can send or receive. The addresses come
# only from TF_VAR_ses_from and TF_VAR_enquiry_notify_email, never from the repository.
resource "aws_sesv2_email_identity" "sender" {
  email_identity         = var.ses_from
  configuration_set_name = aws_sesv2_configuration_set.this.configuration_set_name # reports bounces (alerts.tf)
  # infra/scripts/ci-ses-vars.sh finds the addresses for CI plans by this tag
  tags = { Role = "sender" }
}

resource "aws_sesv2_email_identity" "enquiry_notify" {
  # Reveals only whether the two addresses are the same, not either address
  count          = nonsensitive(lower(var.ses_from) == lower(var.enquiry_notify_email)) ? 0 : 1
  email_identity = var.enquiry_notify_email
  tags           = { Role = "enquiry-notify" }
}
