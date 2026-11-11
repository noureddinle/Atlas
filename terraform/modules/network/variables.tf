variable "project_id" {
  description = "Existing GCP project that will own the network resources."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{4,28}[a-z0-9]$", var.project_id))
    error_message = "Use a 6-30 character project ID: lowercase letters, digits and hyphens; start with a letter and end with a letter or digit."
  }
}

variable "region" {
  description = "GCP region shared by the workload subnets and Cloud NAT."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]+-[a-z]+[0-9]+$", var.region))
    error_message = "Use a region such as europe-west1, without a zone suffix."
  }
}

variable "name" {
  description = "Resource name prefix, limited to 40 characters to leave room for generated suffixes."
  type        = string
  nullable    = false

  validation {
    condition     = can(regex("^[a-z]([a-z0-9-]{0,38}[a-z0-9])?$", var.name))
    error_message = "Use 1-40 lowercase letters, digits or hyphens; start with a letter and end with a letter or digit."
  }
}

variable "cloud_run_subnet_cidr" {
  description = "Canonical RFC 1918 IPv4 CIDR for Cloud Run Direct VPC egress; /26 or larger."
  type        = string
  nullable    = false

  validation {
    condition = try(
      cidrnetmask(var.cloud_run_subnet_cidr) != "" &&
      cidrhost(var.cloud_run_subnet_cidr, 0) == split("/", var.cloud_run_subnet_cidr)[0] &&
      tonumber(split("/", var.cloud_run_subnet_cidr)[1]) <= 26,
      false
    )
    error_message = "Use an IPv4 network CIDR of /26 or larger, with no host bits, such as 10.20.0.0/24."
  }
}

variable "inference_subnet_cidr" {
  description = "Canonical RFC 1918 IPv4 CIDR for the inference VMs; /29 or larger."
  type        = string
  nullable    = false

  validation {
    condition = try(
      cidrnetmask(var.inference_subnet_cidr) != "" &&
      cidrhost(var.inference_subnet_cidr, 0) == split("/", var.inference_subnet_cidr)[0] &&
      tonumber(split("/", var.inference_subnet_cidr)[1]) <= 29,
      false
    )
    error_message = "Use an IPv4 network CIDR of /29 or larger, with no host bits, such as 10.20.1.0/24."
  }
}

variable "private_services_cidr" {
  description = "Canonical RFC 1918 IPv4 allocation for private services access; /24 or larger, with /16 recommended for growth."
  type        = string
  nullable    = false

  validation {
    condition = try(
      cidrnetmask(var.private_services_cidr) != "" &&
      cidrhost(var.private_services_cidr, 0) == split("/", var.private_services_cidr)[0] &&
      tonumber(split("/", var.private_services_cidr)[1]) <= 24,
      false
    )
    error_message = "Use an IPv4 network CIDR of /24 or larger, with no host bits, such as 10.21.0.0/16."
  }
}

variable "nat_enabled" {
  description = "Create Cloud NAT for outbound internet access from the two workload subnets."
  type        = bool
  default     = true
  nullable    = false
}
