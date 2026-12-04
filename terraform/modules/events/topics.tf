locals {
  labels = merge(var.labels, { managed_by = "terraform" })
}

data "google_project" "current" {
  project_id = var.project_id
}

# Every committed Atlas outbox event, as the same public JSON envelope merchants
# receive by webhook. Delivery is at least once: consumers de-duplicate on the
# eventId attribute.
resource "google_pubsub_topic" "events" {
  project = var.project_id
  name    = var.name
  labels  = local.labels

  message_retention_duration = var.retention_duration

  message_storage_policy {
    allowed_persistence_regions = [var.region]
  }
}

# Messages a subscriber failed to process after its maximum attempts land here.
resource "google_pubsub_topic" "dead_letter" {
  project = var.project_id
  name    = "${var.name}-dead"
  labels  = local.labels

  message_storage_policy {
    allowed_persistence_regions = [var.region]
  }
}

# A topic with no subscription drops messages, so dead letters always have one.
# Inspect and replay them by hand during an incident review.
resource "google_pubsub_subscription" "dead_letter_hold" {
  project = var.project_id
  name    = "${var.name}-dead-hold"
  topic   = google_pubsub_topic.dead_letter.id
  labels  = local.labels

  message_retention_duration = "604800s" # 7 days, the subscription maximum
  ack_deadline_seconds       = 60

  expiration_policy {
    ttl = "" # never expire
  }
}

resource "google_pubsub_subscription" "debug" {
  count = var.debug_subscription ? 1 : 0

  project = var.project_id
  name    = "${var.name}-debug"
  topic   = google_pubsub_topic.events.id
  labels  = local.labels

  message_retention_duration = "86400s"

  expiration_policy {
    ttl = "86400s" # deleted after a day without use
  }
}