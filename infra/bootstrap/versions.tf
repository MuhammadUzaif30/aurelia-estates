terraform {
  required_version = "~> 1.17"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
  }

  # First apply uses local state (the bucket doesn't exist yet). Afterwards the state moves
  # into the bucket it created: see README.md, "After the first apply".
}
