locals {
  # Every secret Atlas uses. `readers` maps each workload to the variable that receives the value.
  secret_catalogue = merge(
    {
      migrations-database-url = {
        description = "PostgreSQL URL of the schema owner, for migrations only"
        readers     = { migrations = "DATABASE_URL" }
      }
      api-database-url = {
        description = "PostgreSQL URL of the API role"
        readers     = { api = "DATABASE_URL" }
      }
      worker-database-url = {
        description = "PostgreSQL URL of the worker role"
        readers     = { worker = "DATABASE_URL" }
      }
      webhooks-database-url = {
        description = "PostgreSQL URL of the webhooks role"
        readers     = { webhooks = "DATABASE_URL" }
      }
      redis-auth-token = {
        description = "AUTH token of the cache, supplied to Terraform as TF_VAR_redis_auth_token"
        readers     = {}
      }
      redis-url = {
        description = "rediss:// URL of the cache, including the AUTH token"
        readers     = { api = "REDIS_URL", worker = "REDIS_URL" }
      }
      ai-service-secret = {
        description = "Shared secret between the API, the worker and the chat service"
        readers     = { api = "AI_SERVICE_SECRET", worker = "AI_SERVICE_SECRET", chat = "AI_SERVICE_SECRET" }
      }
      chat-tool-signing-key = {
        description = "Signs chat tool calls: 64 hexadecimal characters"
        readers     = { api = "CHAT_TOOL_SIGNING_KEY", worker = "CHAT_TOOL_SIGNING_KEY" }
      }
      api-key-pepper = {
        description = "Pepper of stored API keys: 64 hexadecimal characters"
        readers     = { api = "API_KEY_PEPPER", worker = "API_KEY_PEPPER" }
      }
      blind-index-key = {
        description = "Key of searchable encrypted fields: 64 hexadecimal characters"
        readers     = { api = "BLIND_INDEX_KEY", worker = "BLIND_INDEX_KEY" }
      }
      voice-token-signing-key = {
        description = "Signs voice session tokens"
        readers     = { chat = "VOICE_TOKEN_SIGNING_KEY" }
      }
      intelligence-service-secret = {
        description = "Shared secret between the API, the worker and the documents service"
        readers = {
          api       = "INTELLIGENCE_SERVICE_SECRET"
          worker    = "INTELLIGENCE_SERVICE_SECRET"
          documents = "INTELLIGENCE_SERVICE_SECRET"
        }
      }
    },
    # The worker sends through Resend until its SES adapter exists.
    var.runtime_adapters.email != null ? {} : {
      resend-api-key = {
        description = "Resend API key"
        readers     = { worker = "RESEND_API_KEY" }
      }
    },
    try(var.application.verification, null) == null ? {} : {
      vove-api-key = {
        description = "Vove API key"
        readers     = { api = "VOVE_API_KEY", worker = "VOVE_API_KEY" }
      }
      vove-webhook-secret = {
        description = "Secret that authenticates Vove callbacks"
        readers     = { api = "VOVE_WEBHOOK_SECRET", worker = "VOVE_WEBHOOK_SECRET" }
      }
    },
    { for name, secret in local.optional_secret_catalogue : name => secret if contains(var.optional_secrets, name) },
  )

  # Model servers read their own key as VLLM_API_KEY; clients use the variable of their client.
  optional_secret_catalogue = {
    kyb-policy = {
      description = "Business verification policy as JSON"
      readers     = { api = "KYB_POLICY_JSON", worker = "KYB_POLICY_JSON" }
    }
    tavily-api-key = {
      description = "Tavily key for public web search in chat"
      readers     = { chat = "TAVILY_API_KEY" }
    }
    gemma-api-key = {
      description = "Key of the language model endpoint"
      readers     = { gemma = "VLLM_API_KEY", chat = "VLLM_API_KEY", documents = "VLLM_API_KEY" }
    }
    whisper-api-key = {
      description = "Key of the speech model endpoint"
      readers     = { whisper = "VLLM_API_KEY", chat = "WHISPER_API_KEY" }
    }
    embeddings-api-key = {
      description = "Key of the embeddings model endpoint"
      readers     = { embeddings = "VLLM_API_KEY", documents = "INTELLIGENCE_EMBEDDING_API_KEY" }
    }
    hugging-face-token = {
      description = "Hugging Face token for gated or rate-limited downloads"
      readers     = { gemma = "HF_TOKEN", whisper = "HF_TOKEN", embeddings = "HF_TOKEN" }
    }
  }

  # Secrets whose variable must be absent while the feature behind it is off.
  uninjected_secrets = concat(
    var.redis == null ? ["redis-url"] : [],
    local.documents_enabled ? [] : ["intelligence-service-secret"],
    local.models_enabled.embeddings ? [] : ["embeddings-api-key"],
  )

  # workload => environment variable => secret ARN
  workload_secrets = {
    for workload in local.workloads : workload => {
      for name, secret in local.secret_catalogue : secret.readers[workload] => module.secrets.secret_arns[name]
      if contains(keys(secret.readers), workload) && !contains(local.uninjected_secrets, name)
    }
  }
}

module "secrets" {
  source = "../../modules/secrets"

  name_prefix          = local.name_prefix
  execution_role_names = module.identity.execution_role_names

  secrets = {
    for name, secret in local.secret_catalogue : name => {
      description = secret.description
      readers     = keys(secret.readers)
    }
  }
}
