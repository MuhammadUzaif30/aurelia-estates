# The apply role may push images to the two project repositories, and nothing else in ECR:
# no repository creation or deletion, no policy, lifecycle or scanning-configuration
# changes, no image deletion, no layer downloads. Tags are immutable, so a pushed tag can't be overwritten.
locals {
  ecr_push_repositories = [
    for name in ["aurelia-app", "aurelia-tools"] :
    "arn:${data.aws_partition.current.partition}:ecr:${var.region}:${var.account_id}:repository/${name}"
  ]
}

data "aws_iam_policy_document" "ecr_push" {
  # A registry login token can't be scoped to a repository (AWS requires "*"); it grants
  # nothing by itself, since every action below is limited to the two repositories.
  statement {
    sid       = "RegistryLogin"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }

  # BatchGetImage reads image manifests: BuildKit checks the manifest while pushing, and
  # the push is refused without it. Layers (GetDownloadUrlForLayer) stay out of reach.
  statement {
    sid = "PushToProjectRepositories"
    actions = [
      "ecr:BatchGetImage",
      "ecr:BatchCheckLayerAvailability",
      "ecr:InitiateLayerUpload",
      "ecr:UploadLayerPart",
      "ecr:CompleteLayerUpload",
      "ecr:PutImage",
    ]
    resources = local.ecr_push_repositories
  }

  # Read back what was pushed: skip a tag that already exists, wait for the scan on push
  # and report its findings and the image size.
  statement {
    sid = "ReadPushedImagesAndScans"
    actions = [
      "ecr:DescribeImages",
      "ecr:DescribeImageScanFindings",
    ]
    resources = local.ecr_push_repositories
  }
}

resource "aws_iam_role_policy" "apply_ecr_push" {
  name   = "ecr-push-project-images"
  role   = aws_iam_role.apply.id
  policy = data.aws_iam_policy_document.ecr_push.json
}
