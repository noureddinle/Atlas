output "target_group_arns" {
  description = "Target group of each service, available once the load balancer routes to it."
  value       = { for name, group in aws_lb_target_group.this : name => group.arn }

  # ECS rejects a service whose target group is not attached to a load balancer.
  depends_on = [aws_lb_listener_rule.forward]
}

output "alias" {
  description = "DNS name and hosted zone of the load balancer, for alias records."
  value = {
    dns_name = aws_lb.this.dns_name
    zone_id  = aws_lb.this.zone_id
  }
}

output "certificate_validation_records" {
  description = "Records that prove ownership of each host name to ACM. Empty when an existing certificate is used."
  value = {
    for hostname in var.certificate_arn == null ? var.hostnames : [] : "acm-${hostname}" => {
      name = one([
        for option in aws_acm_certificate.this[0].domain_validation_options :
        option.resource_record_name if option.domain_name == hostname
      ])
      type = "CNAME"
      ttl  = 300
      records = [one([
        for option in aws_acm_certificate.this[0].domain_validation_options :
        option.resource_record_value if option.domain_name == hostname
      ])]
    }
  }
}

output "metric_dimensions" {
  description = "CloudWatch identifiers of the load balancer and its target groups."
  value = {
    load_balancer = aws_lb.this.arn_suffix
    target_groups = { for name, group in aws_lb_target_group.this : name => group.arn_suffix }
  }
}
