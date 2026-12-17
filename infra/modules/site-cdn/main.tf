# The site's front door: a CloudFront distribution with a WAF, in front of the internal load
# balancer through a VPC origin. Visitors get HTTPS at a *.cloudfront.net address (or an
# optional custom domain); the load balancer has no public address at all.

locals {
  custom_domain = var.custom_domain != null
}

# CloudFront reaches the internal load balancer through an ENI it places in the VPC. The hop
# stays on AWS's network, so it's plain HTTP on port 80.
resource "aws_cloudfront_vpc_origin" "this" {
  vpc_origin_endpoint_config {
    name                   = "${var.name}-alb"
    arn                    = var.alb_arn
    http_port              = 80
    https_port             = 443
    origin_protocol_policy = "http-only"

    origin_ssl_protocols {
      items    = ["TLSv1.2"]
      quantity = 1
    }
  }
}

data "aws_cloudfront_cache_policy" "disabled" {
  name = "Managed-CachingDisabled"
}

data "aws_cloudfront_cache_policy" "optimized" {
  name = "Managed-CachingOptimized"
}

# Every viewer header (Host and Origin included, so the app's server actions see a matching
# Origin and Host), cookies and query strings
data "aws_cloudfront_origin_request_policy" "all_viewer" {
  name = "Managed-AllViewer"
}

resource "aws_cloudfront_distribution" "this" {
  #checkov:skip=CKV_AWS_86:Access logs come with the observability work (8e); the WAF samples requests meanwhile
  #checkov:skip=CKV_AWS_310:One origin; staging has no second region to fail over to
  #checkov:skip=CKV_AWS_174:With CloudFront's default certificate the minimum TLS version can't be set; a custom domain sets TLSv1.2_2021
  #checkov:skip=CKV2_AWS_42:The default *.cloudfront.net certificate unless a custom domain is set (no domain)
  #checkov:skip=CKV_AWS_305:The app serves / itself; a default root object would bypass it
  #checkov:skip=CKV_AWS_374:Staging is limited to the owner's address by the WAF; production should not block countries
  #checkov:skip=CKV2_AWS_32:The app sets its own security headers (CSP per request, HSTS, nosniff, frame and referrer policies)
  #checkov:skip=CKV2_AWS_47:Known-bad-inputs (with its Log4j rule) is on; the anonymous-IP list is left out because it would block the owner on a VPN, and staging admits one address anyway
  enabled         = true
  is_ipv6_enabled = true
  http_version    = "http2and3"
  comment         = "${var.name} site"
  price_class     = "PriceClass_All"
  aliases         = local.custom_domain ? [var.custom_domain] : []
  web_acl_id      = aws_wafv2_web_acl.this.arn

  origin {
    origin_id   = "alb"
    domain_name = var.alb_dns_name

    vpc_origin_config {
      vpc_origin_id            = aws_cloudfront_vpc_origin.this.id
      origin_keepalive_timeout = 5
      origin_read_timeout      = 30
    }
  }

  # Pages are dynamic: nothing cached, everything forwarded
  default_cache_behavior {
    target_origin_id         = "alb"
    viewer_protocol_policy   = "redirect-to-https"
    allowed_methods          = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods           = ["GET", "HEAD"]
    cache_policy_id          = data.aws_cloudfront_cache_policy.disabled.id
    origin_request_policy_id = data.aws_cloudfront_origin_request_policy.all_viewer.id
    compress                 = true
  }

  # Next.js build assets: content-hashed names, so they're cached as long as possible
  ordered_cache_behavior {
    path_pattern           = "/_next/static/*"
    target_origin_id       = "alb"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
    cache_policy_id        = data.aws_cloudfront_cache_policy.optimized.id
    compress               = true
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
