provider "aws" {
  region              = var.region
  allowed_account_ids = [var.account_id]

  default_tags {
    tags = {
      Project     = "aurelia"
      ManagedBy   = "terraform"
      Stack       = "staging-ephemeral"
      Environment = "staging"
    }
  }
}

# CloudFront's WAF lives in us-east-1 (and ACM, for an optional custom domain). The
# organization's policy allows CloudFront, WAF and ACM there.
provider "aws" {
  alias               = "us_east_1"
  region              = "us-east-1"
  allowed_account_ids = [var.account_id]

  default_tags {
    tags = {
      Project     = "aurelia"
      ManagedBy   = "terraform"
      Stack       = "staging-ephemeral"
      Environment = "staging"
    }
  }
}
