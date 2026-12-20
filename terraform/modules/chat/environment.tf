locals {
  managed_environment = {
    NODE_ENV                = "production"
    PORT                    = tostring(var.container_port)
    API_SERVICE_URL         = var.settings.api_url
    VLLM_BASE_URL           = var.settings.language_model_url
    VLLM_MODEL              = var.settings.language_model_name
    WHISPER_BASE_URL        = var.settings.speech_model_url
    WHISPER_MODEL           = var.settings.speech_model_name
    AI_TURN_TIMEOUT_SECONDS = tostring(var.settings.turn_timeout_seconds)
    VOICE_WEBSOCKET_URL     = var.settings.voice_websocket_url
    VOICE_ALLOWED_ORIGINS   = jsonencode(var.settings.voice_origins)
  }

  environment = merge(var.extra_environment, local.managed_environment)
}
