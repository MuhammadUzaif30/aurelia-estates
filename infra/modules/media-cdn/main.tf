# The public address of uploaded media: a CloudFront distribution in front of the private
# media bucket. It reads the bucket through Origin Access Control (the bucket policy allows
# this distribution only), so S3 stays private. It lives in the persistent stack because the
# database stores full media URLs: its address must not change between sessions.

locals {
  custom_domain = var.custom_domain != null
}

resource "aws_cloudfront_origin_access_control" "this" {
  name                              = "${var.name}-media"
  description                       = "CloudFront reads the ${var.name} media bucket"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

# Media keys are random per upload and the app writes the processed image before the URL is
# ever published, so a cached copy never goes stale. The objects carry no Cache-Control (on
# purpose, see HANDOFF-PHASE-8.md): caching is set here.
#
# The 360° viewer loads panoramas as cross-origin WebGL textures. S3's CORS rule answers per
# Origin, so Origin (and the preflight headers) are part of the cache key: a copy cached for
# a plain <img> request, without CORS headers, is never served to the viewer.
resource "aws_cloudfront_cache_policy" "this" {
  name        = "${var.name}-media"
  comment     = "Media: long-lived, varies on Origin for CORS"
  min_ttl     = 0
  default_ttl = var.default_ttl
  max_ttl     = var.max_ttl

  parameters_in_cache_key_and_forwarded_to_origin {
    enable_accept_encoding_gzip   = false
    enable_accept_encoding_brotli = false

    headers_config {
      header_behavior = "whitelist"
      headers {
        items = ["Origin", "Access-Control-Request-Method", "Access-Control-Request-Headers"]
      }
    }
    cookies_config {
      cookie_behavior = "none"
    }
    query_strings_config {
      query_string_behavior = "none"
    }
  }
}

# Uploads are verified images, but if anything else ever got through, the browser still
# won't sniff it into HTML or run it: nosniff, plus a CSP that allows nothing and sandboxes.
resource "aws_cloudfront_response_headers_policy" "this" {
  #checkov:skip=CKV_AWS_259:HSTS is sent (1 year, includeSubDomains) but without preload: only a domain owner can submit to the preload list, never for *.cloudfront.net
  name    = "${var.name}-media"
  comment = "Media: security headers"

  security_headers_config {
    content_type_options {
      override = true
    }
    content_security_policy {
      content_security_policy = "default-src 'none'; sandbox"
      override                = true
    }
    frame_options {
      frame_option = "DENY"
      override     = true
    }
    referrer_policy {
      referrer_policy = "strict-origin-when-cross-origin"
      override        = true
    }
    strict_transport_security {
      access_control_max_age_sec = 31536000
      include_subdomains         = true
      override                   = true
    }
  }
}

resource "aws_cloudfront_distribution" "this" {
  #checkov:skip=CKV_AWS_86:Access logs come with the observability work (8e); public images carry no personal data
  #checkov:skip=CKV_AWS_68:Public images only, nothing to attack behind them; the site distribution has the WAF
  #checkov:skip=CKV2_AWS_47:No WAF here (see CKV_AWS_68); S3 runs no Log4j
  #checkov:skip=CKV_AWS_310:One origin; a failover bucket isn't worth it for staging media
  #checkov:skip=CKV_AWS_174:With CloudFront's default certificate the minimum TLS version can't be set; a custom domain sets TLSv1.2_2021
  #checkov:skip=CKV2_AWS_42:The default *.cloudfront.net certificate unless a custom domain is set (no domain yet)
  #checkov:skip=CKV_AWS_305:A media host has no root object; / answers 403
  #checkov:skip=CKV_AWS_374:Public listing photos for anyone, anywhere; no reason to block countries
  enabled         = true
  is_ipv6_enabled = true
  http_version    = "http2and3"
  comment         = "${var.name} media"
  price_class     = "PriceClass_All"
  aliases         = local.custom_domain ? [var.custom_domain] : []

  origin {
    origin_id                = "media-bucket"
    domain_name              = var.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.this.id
  }

  default_cache_behavior {
    target_origin_id           = "media-bucket"
    viewer_protocol_policy     = "https-only"
    allowed_methods            = ["GET", "HEAD", "OPTIONS"]
    cached_methods             = ["GET", "HEAD", "OPTIONS"]
    cache_policy_id            = aws_cloudfront_cache_policy.this.id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.this.id
    # Images are already compressed
    compress = false
  }

  # A missing or not-yet-finalized object: remember the answer only briefly
  custom_error_response {
    error_code            = 403
    error_caching_min_ttl = 10
  }
  custom_error_response {
    error_code            = 404
    error_caching_min_ttl = 10
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = !local.custom_domain
    acm_certificate_arn            = var.certificate_arn
    ssl_support_method             = local.custom_domain ? "sni-only" : null
    minimum_protocol_version       = local.custom_domain ? "TLSv1.2_2021" : "TLSv1"
  }

  lifecycle {
    precondition {
      condition     = (var.custom_domain == null) == (var.certificate_arn == null)
      error_message = "custom_domain and certificate_arn are set together, or not at all."
    }
  }
}

# Only with a custom domain: point it at the distribution
resource "aws_route53_record" "alias" {
  for_each = local.custom_domain ? toset(["A", "AAAA"]) : toset([])

  zone_id = var.route53_zone_id
  name    = var.custom_domain
  type    = each.key

  alias {
    name                   = aws_cloudfront_distribution.this.domain_name
    zone_id                = aws_cloudfront_distribution.this.hosted_zone_id
    evaluate_target_health = false
  }
}
