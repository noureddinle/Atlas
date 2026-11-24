mock_provider "cloudflare" {
  override_during = plan

  mock_resource "cloudflare_dns_record" {
    defaults = {
      id = "fedcba9876543210fedcba9876543210"
    }
  }
}

variables {
  zone_id   = "0123456789abcdef0123456789abcdef"
  zone_name = "example.com"
  records = {
    "example.com" = {
      name = "example.com.", type = "A", ttl = 300, records = ["203.0.113.10"]
    }
    "app.example.com" = {
      name = "app.example.com.", type = "A", ttl = 300, records = ["203.0.113.10"]
    }
    "www.example.com" = {
      name = "www.example.com.", type = "A", ttl = 300, records = ["203.0.113.10"]
    }
  }
}

run "publish_edge_records" {
  command = plan

  assert {
    condition = (
      toset(keys(cloudflare_dns_record.records)) == toset(["example.com", "app.example.com", "www.example.com"]) &&
      alltrue([
        for hostname, record in cloudflare_dns_record.records :
        record.zone_id == var.zone_id &&
        record.name == hostname &&
        record.type == "A" &&
        record.content == one(var.records[hostname].records) &&
        record.ttl == var.records[hostname].ttl &&
        !record.proxied
      ])
    )
    error_message = "Every edge hostname must publish its IPv4 address in the selected zone with its TTL and Cloudflare proxy disabled."
  }

  assert {
    condition = (
      toset(keys(output.records)) == toset(keys(var.records)) &&
      alltrue([
        for hostname, record in output.records :
        record.id == "fedcba9876543210fedcba9876543210" &&
        record.zone_id == var.zone_id &&
        record.name == hostname &&
        record.type == "A" &&
        record.content == one(var.records[hostname].records) &&
        record.ttl == var.records[hostname].ttl &&
        !record.proxied
      ])
    )
    error_message = "Outputs must expose the managed record identifiers and DNS settings keyed by hostname."
  }
}

run "preserve_distinct_addresses_and_ttl_boundaries" {
  command = plan
  variables {
    records = {
      "example.com" = {
        name = "example.com", type = "A", ttl = 60, records = ["203.0.113.10"]
      }
      "payments.eu.example.com" = {
        name = "payments.eu.example.com.", type = "A", ttl = 86400, records = ["198.51.100.20"]
      }
    }
  }

  assert {
    condition = (
      length(output.records) == 2 &&
      output.records["example.com"].content == "203.0.113.10" &&
      output.records["example.com"].ttl == 60 &&
      output.records["payments.eu.example.com"].name == "payments.eu.example.com" &&
      output.records["payments.eu.example.com"].content == "198.51.100.20" &&
      output.records["payments.eu.example.com"].ttl == 86400 &&
      alltrue([for record in output.records : !record.proxied])
    )
    error_message = "Apex and nested hostnames must keep independent addresses and accept both TTL limits, with or without a trailing dot in the input name."
  }
}

run "reject_invalid_zone_id" {
  command = plan
  variables {
    zone_id = "not-a-cloudflare-zone-id"
  }
  expect_failures = [var.zone_id]
}

run "reject_uppercase_zone_id" {
  command = plan
  variables {
    zone_id = "0123456789ABCDEF0123456789ABCDEF"
  }
  expect_failures = [var.zone_id]
}

run "reject_single_label_zone" {
  command = plan
  variables {
    zone_name = "com"
  }
  expect_failures = [var.zone_name]
}

run "reject_empty_records" {
  command = plan
  variables {
    records = {}
  }
  expect_failures = [var.records]
}

run "reject_foreign_hostname" {
  command = plan
  variables {
    records = {
      "app.other.com" = {
        name = "app.other.com.", type = "A", ttl = 300, records = ["203.0.113.10"]
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_deceptive_zone_suffix" {
  command = plan
  variables {
    records = {
      "notexample.com" = {
        name = "notexample.com.", type = "A", ttl = 300, records = ["203.0.113.10"]
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_mismatched_record_name" {
  command = plan
  variables {
    records = {
      "app.example.com" = {
        name = "www.example.com.", type = "A", ttl = 300, records = ["203.0.113.10"]
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_uppercase_hostname" {
  command = plan
  variables {
    records = {
      "App.example.com" = {
        name = "App.example.com.", type = "A", ttl = 300, records = ["203.0.113.10"]
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_wildcard_hostname" {
  command = plan
  variables {
    records = {
      "*.example.com" = {
        name = "*.example.com.", type = "A", ttl = 300, records = ["203.0.113.10"]
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_overlong_hostname_label" {
  command = plan
  variables {
    records = {
      "${join("", [for _ in range(64) : "a"])}.example.com" = {
        name = "${join("", [for _ in range(64) : "a"])}.example.com.", type = "A", ttl = 300, records = ["203.0.113.10"]
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_overlong_hostname" {
  command = plan
  variables {
    records = {
      "${join("", [for _ in range(4) : "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa."])}example.com" = {
        name = "${join("", [for _ in range(4) : "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa."])}example.com.", type = "A", ttl = 300, records = ["203.0.113.10"]
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_non_a_record" {
  command = plan
  variables {
    records = {
      "app.example.com" = {
        name = "app.example.com.", type = "CNAME", ttl = 300, records = ["203.0.113.10"]
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_missing_address" {
  command = plan
  variables {
    records = {
      "app.example.com" = {
        name = "app.example.com.", type = "A", ttl = 300, records = []
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_multiple_addresses" {
  command = plan
  variables {
    records = {
      "app.example.com" = {
        name = "app.example.com.", type = "A", ttl = 300, records = ["203.0.113.10", "203.0.113.11"]
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_invalid_ipv4_address" {
  command = plan
  variables {
    records = {
      "app.example.com" = {
        name = "app.example.com.", type = "A", ttl = 300, records = ["203.0.113.256"]
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_ipv6_address" {
  command = plan
  variables {
    records = {
      "app.example.com" = {
        name = "app.example.com.", type = "A", ttl = 300, records = ["2001:db8::1"]
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_cidr_address" {
  command = plan
  variables {
    records = {
      "app.example.com" = {
        name = "app.example.com.", type = "A", ttl = 300, records = ["203.0.113.10/32"]
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_ttl_below_minimum" {
  command = plan
  variables {
    records = {
      "app.example.com" = {
        name = "app.example.com.", type = "A", ttl = 59, records = ["203.0.113.10"]
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_ttl_above_maximum" {
  command = plan
  variables {
    records = {
      "app.example.com" = {
        name = "app.example.com.", type = "A", ttl = 86401, records = ["203.0.113.10"]
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_fractional_ttl" {
  command = plan
  variables {
    records = {
      "app.example.com" = {
        name = "app.example.com.", type = "A", ttl = 300.5, records = ["203.0.113.10"]
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_null_record" {
  command = plan
  variables {
    records = { "app.example.com" = null }
  }
  expect_failures = [var.records]
}

run "reject_null_record_name" {
  command = plan
  variables {
    records = {
      "app.example.com" = {
        name = null, type = "A", ttl = 300, records = ["203.0.113.10"]
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_null_address_list" {
  command = plan
  variables {
    records = {
      "app.example.com" = {
        name = "app.example.com.", type = "A", ttl = 300, records = null
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_null_address" {
  command = plan
  variables {
    records = {
      "app.example.com" = {
        name = "app.example.com.", type = "A", ttl = 300, records = [null]
      }
    }
  }
  expect_failures = [var.records]
}

run "reject_null_ttl" {
  command = plan
  variables {
    records = {
      "app.example.com" = {
        name = "app.example.com.", type = "A", ttl = null, records = ["203.0.113.10"]
      }
    }
  }
  expect_failures = [var.records]
}
