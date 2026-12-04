output "topic" {
  description = "Event topic: name for EVENT_BUS_TOPIC, id for subscriptions."
  value = {
    id   = google_pubsub_topic.events.id
    name = google_pubsub_topic.events.name
  }
}

output "dead_letter_topic" {
  description = "Dead-letter topic id for subscribers' dead_letter_policy."
  value = {
    id   = google_pubsub_topic.dead_letter.id
    name = google_pubsub_topic.dead_letter.name
  }
}

output "pubsub_service_agent" {
  description = "IAM member of the Pub/Sub service agent; grant it roles/pubsub.subscriber on any subscription that uses dead lettering."
  value       = local.pubsub_service_agent
}