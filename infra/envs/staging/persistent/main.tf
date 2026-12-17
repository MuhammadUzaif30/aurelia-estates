# Staging pieces that stay up between sessions (a couple of dollars a month): the media
# bucket and the app's secrets, which must outlive the database (a restored snapshot keeps
# its users and their passwords).
module "media" {
  source      = "../../../modules/media-bucket"
  bucket_name = "aurelia-media-staging-${var.account_id}-${var.region}"
  # Set once the site's CloudFront URL or domain exists (phase 8 PR 4)
  cors_origins = var.site_origins
}

module "secrets" {
  source      = "../../../modules/app-secrets"
  name_prefix = "aurelia/staging"
}
