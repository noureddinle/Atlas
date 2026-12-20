# RDS certificates are signed by AWS's private RDS authority, which Node.js does not trust by
# default. Each database client therefore runs a short init container, from its own image, that
# downloads the regional bundle over public HTTPS into a volume shared with the application.
locals {
  ca_directory = "/etc/rds-ca"
  ca_path      = "${local.ca_directory}/bundle.pem"
  ca_url       = "https://truststore.pki.rds.amazonaws.com/${var.aws_region}/${var.aws_region}-bundle.pem"

  ca_download_script = join(" ", [
    "fetch(process.argv[1])",
    ".then(async (response) => {",
    "if (!response.ok) throw new Error('HTTP ' + response.status);",
    "require('node:fs').writeFileSync(process.argv[2], await response.text(), { mode: 0o444 });",
    "})",
    ".catch((error) => { console.error('RDS CA download failed:', error.message); process.exit(1); });",
  ])
}
