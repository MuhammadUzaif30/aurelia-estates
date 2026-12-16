# Staging pieces that stay up between sessions (cents a month): the media bucket.
module "media" {
  source      = "../../../modules/media-bucket"
  bucket_name = "aurelia-media-staging-${var.account_id}-${var.region}"
  # Set once the site's CloudFront URL or domain exists (phase 8 PR 4)
  cors_origins = var.site_origins
}
