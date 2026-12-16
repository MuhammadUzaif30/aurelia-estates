# State lives in the bucket this stack created (moved there with `terraform init -migrate-state`
# after the first apply; see README.md).
terraform {
  backend "s3" {
    bucket       = "aurelia-tfstate-525954222038-ap-southeast-2"
    key          = "bootstrap/terraform.tfstate"
    region       = "ap-southeast-2"
    encrypt      = true
    kms_key_id   = "alias/aurelia-tfstate"
    use_lockfile = true
  }
}
