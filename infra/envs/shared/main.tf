# Shared by every environment: one registry, so the image tested in staging is the exact
# image promoted to prod (build once, promote).
module "ecr" {
  source       = "../../modules/ecr"
  repositories = ["aurelia-app", "aurelia-tools"]
}
