locals {
  managed_environment = {
    VLLM_BASE_URL                   = var.settings.language_model_url
    VLLM_MODEL                      = var.settings.language_model_name
    INTELLIGENCE_EMBEDDING_BASE_URL = try(var.settings.embeddings.url, null)
    INTELLIGENCE_EMBEDDING_MODEL    = try(var.settings.embeddings.model, null)
  }

  environment = {
    for name, value in merge(var.extra_environment, local.managed_environment) : name => value if value != null
  }
}
