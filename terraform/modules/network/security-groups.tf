# Every workload has its own group, created whether or not the workload is enabled. Groups are
# free, and fixed groups let services be switched on and off without dependency cycles.
locals {
  security_groups = {
    public-edge     = "Public load balancer"
    private-edge    = "Private load balancer for HTTPS traffic between services"
    api             = "API service"
    worker          = "Worker service"
    webhooks        = "Webhooks service"
    chat            = "Chat service"
    documents       = "Documents service"
    migrations      = "Database migration task"
    gemma           = "Gemma language model"
    whisper         = "Whisper speech model"
    embeddings      = "Embeddings model"
    model-instances = "GPU container instances"
  }

  # Ports the container images listen on.
  service_ports = {
    api        = 8080
    webhooks   = 8080
    chat       = 8080
    documents  = 8080
    gemma      = 8000
    whisper    = 8000
    embeddings = 8000
  }

  # The complete list of allowed calls between workloads. Anything absent is blocked.
  connections = {
    public-edge-to-api      = { from = "public-edge", to = "api", port = local.service_ports.api }
    public-edge-to-chat     = { from = "public-edge", to = "chat", port = local.service_ports.chat }
    private-edge-to-api     = { from = "private-edge", to = "api", port = local.service_ports.api }
    private-edge-to-gemma   = { from = "private-edge", to = "gemma", port = local.service_ports.gemma }
    private-edge-to-whisper = { from = "private-edge", to = "whisper", port = local.service_ports.whisper }
    chat-to-private-edge    = { from = "chat", to = "private-edge", port = 443 }
    api-to-chat             = { from = "api", to = "chat", port = local.service_ports.chat }
    worker-to-chat          = { from = "worker", to = "chat", port = local.service_ports.chat }
    api-to-documents        = { from = "api", to = "documents", port = local.service_ports.documents }
    worker-to-documents     = { from = "worker", to = "documents", port = local.service_ports.documents }
    documents-to-gemma      = { from = "documents", to = "gemma", port = local.service_ports.gemma }
    documents-to-embeddings = { from = "documents", to = "embeddings", port = local.service_ports.embeddings }
  }

  # Outbound TCP to the internet: AWS APIs, image pulls, providers and model downloads.
  internet_egress = merge(
    {
      for name in ["api", "worker", "chat", "documents", "migrations", "gemma", "whisper", "embeddings", "model-instances"] :
      "${name}-443" => { group = name, port = 443 }
    },
    {
      # 443 is always needed for AWS APIs; the others reach merchant endpoints.
      for port in setunion([443], var.webhook_delivery_ports) :
      "webhooks-${port}" => { group = "webhooks", port = port }
    },
  )

  public_ingress = {
    for pair in setproduct([80, 443], var.public_ingress_cidrs) :
    "${pair[0]}-${pair[1]}" => { port = pair[0], cidr = pair[1] }
  }
}

resource "aws_security_group" "this" {
  for_each = local.security_groups

  name        = "${var.name_prefix}-${each.key}"
  description = each.value
  vpc_id      = aws_vpc.this.id

  tags = { Name = "${var.name_prefix}-${each.key}" }
}

resource "aws_vpc_security_group_ingress_rule" "connection" {
  for_each = local.connections

  security_group_id            = aws_security_group.this[each.value.to].id
  referenced_security_group_id = aws_security_group.this[each.value.from].id
  description                  = "From ${each.value.from}"
  ip_protocol                  = "tcp"
  from_port                    = each.value.port
  to_port                      = each.value.port
}

resource "aws_vpc_security_group_egress_rule" "connection" {
  for_each = local.connections

  security_group_id            = aws_security_group.this[each.value.from].id
  referenced_security_group_id = aws_security_group.this[each.value.to].id
  description                  = "To ${each.value.to}"
  ip_protocol                  = "tcp"
  from_port                    = each.value.port
  to_port                      = each.value.port
}

resource "aws_vpc_security_group_egress_rule" "internet" {
  for_each = local.internet_egress

  security_group_id = aws_security_group.this[each.value.group].id
  description       = "TCP ${each.value.port} to the internet through NAT"
  ip_protocol       = "tcp"
  from_port         = each.value.port
  to_port           = each.value.port
  cidr_ipv4         = "0.0.0.0/0"
}

# The only ingress from outside the VPC. Port 80 exists solely to redirect to HTTPS.
resource "aws_vpc_security_group_ingress_rule" "public" {
  for_each = local.public_ingress

  security_group_id = aws_security_group.this["public-edge"].id
  description       = "TCP ${each.value.port} from ${each.value.cidr}"
  ip_protocol       = "tcp"
  from_port         = each.value.port
  to_port           = each.value.port
  cidr_ipv4         = each.value.cidr
}
