terraform {
  required_version = "~> 1.16"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
  }

  # Bucket, key and region come from backend.hcl, created from backend.hcl.example.
  backend "s3" {
    encrypt      = true
    use_lockfile = true
  }
}
