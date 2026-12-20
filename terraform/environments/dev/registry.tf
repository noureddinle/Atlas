module "registry" {
  source = "../../modules/registry"

  name_prefix = local.name_prefix

  # Model images are over 10 GB each, so fewer are kept.
  repositories = {
    for workload in local.workloads : workload => {
      tagged_images_kept = contains(["gemma", "whisper", "embeddings"], workload) ? 3 : 30
    }
  }
}
