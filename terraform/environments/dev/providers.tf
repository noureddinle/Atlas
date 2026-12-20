provider "aws" {
  region = var.aws_region

  # Refuses to run with credentials for any other account.
  allowed_account_ids = [var.aws_account_id]

  default_tags {
    tags = {
      Project     = "atlas"
      Environment = var.environment
      ManagedBy   = "terraform"
    }
  }
}
