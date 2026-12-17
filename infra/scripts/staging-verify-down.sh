#!/usr/bin/env bash
# After a teardown: checks with AWS that nothing billable from staging's ephemeral stack is
# left, and that the final snapshot is there. Read-only. Fails if anything remains.
#
#   infra/scripts/staging-verify-down.sh [final-snapshot-name]
set -euo pipefail

export AWS_REGION="${AWS_REGION:-ap-southeast-2}" AWS_PAGER=""
left=0
none() { # none "what" command…
  local what=$1 found; shift
  found=$("$@" --output text)
  if [[ -z "$found" || "$found" == None ]]; then echo "gone     $what"; else echo "LEFT     $what: $found"; left=1; fi
}

tagged='Name=tag:Project,Values=aurelia'
none "NAT gateways" aws ec2 describe-nat-gateways --filter "$tagged" Name=state,Values=pending,available,deleting --query 'NatGateways[].NatGatewayId'
none "Elastic IPs" aws ec2 describe-addresses --filters "$tagged" --query 'Addresses[].AllocationId'
none "VPCs" aws ec2 describe-vpcs --filters "$tagged" --query 'Vpcs[].VpcId'
none "load balancers" aws elbv2 describe-load-balancers --query "LoadBalancers[?starts_with(LoadBalancerName,'aurelia-staging')].LoadBalancerName"
none "ECS clusters" aws ecs list-clusters --query "clusterArns[?contains(@,'aurelia-staging')]"
none "databases" aws rds describe-db-instances --query "DBInstances[?starts_with(DBInstanceIdentifier,'aurelia-staging')].DBInstanceIdentifier"
none "VPC origins" aws cloudfront list-vpc-origins --query "VpcOriginList.Items[?starts_with(Name,'aurelia-staging')].Id"
none "site distributions" aws cloudfront list-distributions --query "DistributionList.Items[?Comment=='aurelia-staging site'].Id"
none "WAF web ACLs" aws wafv2 list-web-acls --region us-east-1 --scope CLOUDFRONT --query "WebACLs[?starts_with(Name,'aurelia-staging')].Name"

if [[ -n "${1:-}" ]]; then
  status=$(aws rds describe-db-snapshots --db-snapshot-identifier "$1" --query 'DBSnapshots[0].Status' --output text)
  echo "snapshot $1: $status"
  [[ "$status" == available ]] || left=1
fi
if [[ $left != 0 ]]; then echo "Something is still there; see above." >&2; exit 1; fi
echo "Staging is down."
