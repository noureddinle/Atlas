# Load balancer routing, TLS and access.

mock_provider "aws" {
  source          = "./tests/mocks"
  override_during = plan
}

variables {
  name                 = "atlas-dev-public"
  internal             = false
  network              = { vpc_id = "vpc-test", subnet_ids = ["subnet-a", "subnet-b"], security_group_id = "sg-edge" }
  hostnames            = ["api.example.com"]
  target_groups        = { api = { port = 8080, deregistration_delay = 75 } }
  rules                = { api = { priority = 100, target_group = "api", hostname = "api.example.com", paths = ["/v1/*"] } }
  blocked_paths        = ["/internal", "/internal/*"]
  idle_timeout_seconds = 115
  deletion_protection  = true
}

run "public" {
  command = plan
  module {
    source = "../../modules/edge"
  }

  assert {
    condition     = one(aws_lb_listener.https.default_action).type == "fixed-response" && one(one(aws_lb_listener.https.default_action).fixed_response).status_code == "404"
    error_message = "Unknown requests must receive a 404."
  }

  assert {
    condition     = one(one(aws_lb_listener.http[0].default_action).redirect).protocol == "HTTPS"
    error_message = "Plain HTTP must only redirect."
  }

  assert {
    condition     = aws_lb_listener_rule.blocked[0].priority < aws_lb_listener_rule.forward["api"].priority && one(aws_lb_listener_rule.blocked[0].action).type == "fixed-response"
    error_message = "Internal paths must be refused before any forwarding rule."
  }

  assert {
    condition     = aws_lb.this.drop_invalid_header_fields && aws_lb.this.enable_deletion_protection && length(aws_lb.this.access_logs) == 0 && length(aws_wafv2_web_acl.this) == 0
    error_message = "The public ALB must reject malformed headers, protect against deletion and start without raw request logs or WAF."
  }

  assert {
    condition     = one(aws_lb_target_group.this["api"].health_check).path == "/health"
    error_message = "The public API target group must check liveness so dependency outages do not trigger ECS replacements."
  }
}

run "private" {
  command = plan
  module {
    source = "../../modules/edge"
  }
  variables {
    name          = "atlas-dev-private"
    internal      = true
    blocked_paths = []
  }

  assert {
    condition     = aws_lb.this.internal && length(aws_lb_listener.http) == 0 && length(aws_lb_listener_rule.blocked) == 0
    error_message = "The private load balancer must accept HTTPS only."
  }

  assert {
    condition     = one(aws_lb_target_group.this["api"].health_check).path == "/health" && length(aws_lb.this.access_logs) == 0
    error_message = "The private ALB must check liveness and omit raw request logs."
  }
}

run "waf_without_request_capture" {
  command = plan
  module {
    source = "../../modules/edge"
  }
  variables {
    waf = { requests_per_5_minutes = 2000 }
  }

  assert {
    condition     = length(aws_lb.this.access_logs) == 0 && length(aws_wafv2_web_acl_association.this) == 1
    error_message = "Enabling WAF must keep checkout tokens out of raw ALB logs."
  }

  assert {
    condition     = !one(aws_wafv2_web_acl.this[0].visibility_config).sampled_requests_enabled && alltrue([for rule in aws_wafv2_web_acl.this[0].rule : !rule.visibility_config[0].sampled_requests_enabled])
    error_message = "WAF must not store sampled requests, whose URLs contain checkout tokens."
  }
}

run "rule_for_an_unknown_host_is_refused" {
  command = plan
  module {
    source = "../../modules/edge"
  }
  variables {
    rules = { api = { priority = 100, target_group = "api", hostname = "other.example.com", paths = ["/*"] } }
  }
  expect_failures = [var.rules]
}
