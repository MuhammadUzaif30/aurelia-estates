provider "aws" {
  region              = var.region
  allowed_account_ids = [var.account_id]

  default_tags {
    tags = {
      Project     = "aurelia"
      ManagedBy   = "terraform"
      Stack       = "staging-persistent"
      Environment = "staging"
    }
  }
}

# CloudFront takes certificates only from us-east-1. Used only with a custom domain; the
# organization's policy allows CloudFront, WAF and ACM there.
provider "aws" {
  alias               = "us_east_1"
  region              = "us-east-1"
  allowed_account_ids = [var.account_id]

  default_tags {
    tags = {
      Project     = "aurelia"
      ManagedBy   = "terraform"
      Stack       = "staging-persistent"
      Environment = "staging"
    }
  }
}
