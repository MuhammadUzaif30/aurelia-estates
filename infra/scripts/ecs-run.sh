#!/usr/bin/env bash
# Runs one of staging's one-off tasks on ECS Fargate, waits for it, prints its log and
# exits with the task's exit code.
#
#   infra/scripts/ecs-run.sh db-setup              database users (as the RDS master)
#   infra/scripts/ecs-run.sh migrate               prisma migrate deploy (as the migrator)
#   infra/scripts/ecs-run.sh admin-bootstrap       the first admin, from the admin-bootstrap secret
#   infra/scripts/ecs-run.sh admin-bootstrap --reset   a new password for that admin
#   infra/scripts/ecs-run.sh smoke                 checks the running site through CloudFront
#   infra/scripts/ecs-run.sh smoke --test-listener     the next version, during a deploy
#
# Uses your AWS session (aws login) and the ephemeral stack's outputs, so run it after the
# stack is applied. Tasks run in the private app subnets with the tools security group.
set -euo pipefail

REGION="${AWS_REGION:-ap-southeast-2}"
STACK="$(cd "$(dirname "$0")/../envs/staging/ephemeral" && pwd)"
task="${1:-}"
shift || true

case "$task" in
  db-setup | migrate) [[ $# -eq 0 ]] || { echo "$task takes no options" >&2; exit 2; } ;;
  admin-bootstrap) [[ $# -eq 0 || "$*" == "--reset" ]] || { echo "admin-bootstrap takes only --reset" >&2; exit 2; } ;;
  smoke) [[ $# -eq 0 || "$*" == "--test-listener" ]] || { echo "smoke takes only --test-listener" >&2; exit 2; } ;;
  *) sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2 ;;
esac

json() { python3 -c "import json,sys; d=json.load(sys.stdin); print($1)"; }

outputs=$(terraform -chdir="$STACK" output -json)
cluster=$(json "d['cluster_name']['value']" <<<"$outputs")
family=$(json "d['task_families']['value']['$task']" <<<"$outputs")
subnets=$(json "','.join(d['app_subnet_ids']['value'])" <<<"$outputs")
security_group=$(json "d['tools_security_group_id']['value']" <<<"$outputs")
log_group=$(json "d['log_group_name']['value']" <<<"$outputs")

args=(--region "$REGION" --cluster "$cluster" --task-definition "$family" --launch-type FARGATE --count 1
  --started-by "ecs-run-$task"
  --network-configuration "awsvpcConfiguration={subnets=[$subnets],securityGroups=[$security_group],assignPublicIp=DISABLED}")
if [[ "${1:-}" == "--reset" ]]; then
  args+=(--overrides '{"containerOverrides":[{"name":"admin-bootstrap","command":["tsx","scripts/admin-bootstrap.ts","--reset"]}]}')
elif [[ "${1:-}" == "--test-listener" ]]; then
  test_url=$(json "d['test_url']['value']" <<<"$outputs")
  args+=(--overrides "{\"containerOverrides\":[{\"name\":\"smoke\",\"command\":[\"tsx\",\"scripts/smoke.ts\",\"--target\",\"$test_url\",\"--direct\"]}]}")
fi

result=$(aws ecs run-task "${args[@]}" --output json)
failures=$(json "'; '.join(f.get('reason','') + ' ' + f.get('detail','') for f in d['failures'])" <<<"$result")
[[ -z "$failures" ]] || { echo "ECS couldn't start the task: $failures" >&2; exit 1; }
task_arn=$(json "d['tasks'][0]['taskArn']" <<<"$result")
task_id="${task_arn##*/}"
echo "Started $task ($task_id); waiting for it to finish…"

# The waiter polls every 6 s, 100 times: up to 10 minutes
aws ecs wait tasks-stopped --region "$REGION" --cluster "$cluster" --tasks "$task_arn"

stopped=$(aws ecs describe-tasks --region "$REGION" --cluster "$cluster" --tasks "$task_arn" --output json)
exit_code=$(json "d['tasks'][0]['containers'][0].get('exitCode', '')" <<<"$stopped")
reason=$(json "d['tasks'][0].get('stoppedReason', '')" <<<"$stopped")

echo "── log ($log_group, $task/$task/$task_id) ──"
aws logs get-log-events --region "$REGION" --log-group-name "$log_group" \
  --log-stream-name "$task/$task/$task_id" --start-from-head --query 'events[].message' --output text \
  2>/dev/null | tr '\t' '\n' || echo "(no log: the container never started)"
echo "──"

if [[ "$exit_code" == "0" ]]; then
  echo "$task finished successfully."
else
  echo "$task failed (exit code ${exit_code:-none}): $reason" >&2
  exit 1
fi
