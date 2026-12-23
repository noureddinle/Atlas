# Combinations that must be refused before anything is planned.

mock_provider "aws" {
  source          = "./tests/mocks"
  override_during = plan
}

variables {
  aws_account_id = "123456789012"
  aws_region     = "eu-test-1"
  network = {
    vpc_cidr           = "10.20.0.0/16"
    availability_zones = ["eu-test-1a", "eu-test-1b"]
    nat_gateway_mode   = "single"
  }
  redis_auth_token = "test-only-token-0123456789"
  database         = {}
  redis            = {}
  application = {
    web_origin                   = "https://app.example.com"
    checkout_public_base_url     = "https://pay.example.com"
    payment_link_public_base_url = "https://pay.example.com/links"
    api_public_origin            = "https://api.example.com"
  }
  email  = { from_address = "no-reply@example.com" }
  domain = { name = "example.com", hosted_zone_id = "Z0123456789ABC" }
}

run "api_without_redis" {
  command = plan
  variables {
    redis    = null
    services = { api = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000001" } }
  }
  expect_failures = [var.services]
}

run "api_without_a_database" {
  command = plan
  variables {
    database = null
    services = { api = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000001" } }
  }
  expect_failures = [var.services]
}

run "service_without_internet_access" {
  command = plan
  variables {
    network = {
      vpc_cidr           = "10.20.0.0/16"
      availability_zones = ["eu-test-1a", "eu-test-1b"]
    }
    services = { api = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000001" } }
  }
  expect_failures = [var.services]
}

run "image_tag_instead_of_a_digest" {
  command = plan
  variables {
    services = { api = { image_digest = "latest" } }
  }
  expect_failures = [var.services]
}

run "chat_without_models" {
  command = plan
  variables {
    services = {
      api  = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000001" }
      chat = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000002" }
    }
  }
  expect_failures = [var.services]
}

run "chat_without_a_domain" {
  command = plan
  variables {
    domain = null
    services = {
      api = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000001" }
      chat = {
        image_digest   = "sha256:0000000000000000000000000000000000000000000000000000000000000002"
        language_model = { url = "https://models.example.com/v1", name = "example" }
        speech_model   = { url = "https://speech.example.com/v1", name = "example" }
      }
    }
  }
  expect_failures = [var.services]
}

run "documents_without_a_model" {
  command = plan
  variables {
    services = { documents = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000001" } }
  }
  expect_failures = [var.services]
}

run "edge_without_a_domain" {
  command = plan
  variables {
    domain = null
    edge   = {}
  }
  expect_failures = [var.edge]
}

run "redis_without_a_token" {
  command = plan
  variables {
    redis_auth_token = null
  }
  expect_failures = [var.redis_auth_token]
}

run "migrations_without_a_database" {
  command = plan
  variables {
    database   = null
    migrations = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000001" }
  }
  expect_failures = [var.migrations]
}

run "models_without_internet_access" {
  command = plan
  variables {
    network = {
      vpc_cidr           = "10.20.0.0/16"
      availability_zones = ["eu-test-1a", "eu-test-1b"]
    }
    models = { gemma = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000001" } }
  }
  expect_failures = [var.models]
}

run "empty_models" {
  command = plan
  variables {
    models = {}
  }
  expect_failures = [var.models]
}

run "null_sender_address" {
  command = plan
  variables {
    email = { from_address = null }
  }
  expect_failures = [var.email]
}

run "sender_address_with_leading_dot" {
  command = plan
  variables {
    email = { from_address = ".billing@example.com" }
  }
  expect_failures = [var.email]
}

run "sender_address_with_consecutive_dots" {
  command = plan
  variables {
    email = { from_address = "billing..alerts@example.com" }
  }
  expect_failures = [var.email]
}

run "sender_address_with_trailing_dot" {
  command = plan
  variables {
    email = { from_address = "billing.@example.com" }
  }
  expect_failures = [var.email]
}

run "sender_domain_label_with_leading_hyphen" {
  command = plan
  variables {
    email = { from_address = "billing@mail.-example.com" }
  }
  expect_failures = [var.email]
}

run "formatted_sender_too_long" {
  command = plan
  variables {
    # The flag counts as two code points, bringing the formatted sender to 321.
    email = {
      from_name    = "Atlas 🇲🇦"
      from_address = "${join("", [for _ in range(298) : "a"])}@example.com"
    }
  }
  expect_failures = [var.email]
}

run "sender_address_with_a_display_name" {
  command = plan
  variables {
    email = { from_address = "Atlas <no-reply@example.com>" }
  }
  expect_failures = [var.email]
}

run "sender_name_with_a_line_break" {
  command = plan
  variables {
    email = { from_address = "no-reply@example.com", from_name = "Atlas\nBcc: other@example.com" }
  }
  expect_failures = [var.email]
}

run "api_without_a_sender" {
  command = plan
  variables {
    email    = null
    services = { api = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000001" } }
  }
  expect_failures = [var.services]
}

run "worker_without_a_sender" {
  command = plan
  variables {
    email    = null
    services = { worker = { image_digest = "sha256:0000000000000000000000000000000000000000000000000000000000000001" } }
  }
  expect_failures = [var.services]
}

run "unknown_optional_secret" {
  command = plan
  variables {
    optional_secrets = ["not-a-secret"]
  }
  expect_failures = [var.optional_secrets]
}
