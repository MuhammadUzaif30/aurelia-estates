#!/usr/bin/env bash
# Deploys a version that's already in ECR to the running staging, blue/green:
#
#   [IMAGE_TAG=<commit>] infra/scripts/deploy-staging.sh     (default: the newest image)
#
#   1. New migrations? Take a database snapshot, then migrate. If that fails, stop here:
#      the old version keeps serving, and the snapshot stays.
#   2. ECS starts the new version beside the old one and pauses with it on the test
#      listener only. The smoke test runs there.
#   3. Visitors move over. The smoke test runs again, through CloudFront, and the alarms
#      are watched for 10 minutes while the old version is still running.
#   4. Any failure rolls back: the old version is live again within seconds.
#
# Does nothing when staging is down. Settings (environment variables, secrets, CPU) are the
# running ones; a change to those in Terraform reaches staging at the next "up". Needs the
# full git history, to see which migrations are new.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
export AWS_REGION="${AWS_REGION:-ap-southeast-2}" AWS_PAGER=""
NAME=aurelia-staging
ALARMS=("$NAME-app-5xx" "$NAME-alb-5xx" "$NAME-slow-pages" "$NAME-app-unhealthy-blue" "$NAME-app-unhealthy-green")
BAKE_MINUTES=10
WORK="$(mktemp -d)"

deployment="" # set while a deployment is under way
describe() { aws ecs describe-service-deployments --service-deployment-arns "$deployment" --output json; }
step() { describe | node "$HERE/deploy-lib.mjs" step; }
# shellcheck disable=SC2016 # JavaScript, not shell
status() { describe | node -p 'const d = JSON.parse(require("fs").readFileSync(0)).serviceDeployments[0]; `${d.status} ${d.lifecycleStage ?? ""} ${d.statusReason ?? ""}`.trim()'; }
note() { if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then echo "$1" >>"$GITHUB_STEP_SUMMARY"; fi; }

# However the script ends, never leave a half-done deployment behind. If even this fails,
# the pause runs out after 15 minutes and ECS rolls back by itself.
roll_back() {
  local now arn=$deployment
  now=$(step || echo unknown)
  case "$now" in
    finished | failed) ;;
    test\ *)
      echo "Rolling back"
      aws ecs continue-service-deployment --service-deployment-arn "$arn" --hook-id "${now#test }" --action ROLLBACK --output text >/dev/null ;;
    *)
      echo "Rolling back"
      aws ecs stop-service-deployment --service-deployment-arn "$arn" --stop-type ROLLBACK --output text >/dev/null ;;
  esac
  for _ in $(seq 60); do
    now=$(status || echo unknown)
    case "$now" in ROLLBACK_SUCCESSFUL* | STOPPED* | ROLLBACK_FAILED* | SUCCESSFUL*) break ;; esac
    sleep 10
  done
  echo "Deployment: $now"
  note "### Deploy failed"
  note "Deployment status: \`${now%% *}\`. After a rollback the previous version is serving."
}
finish() {
  local code=$?
  if [[ -n "$deployment" ]]; then roll_back || echo "The rollback itself failed; look at the ECS service now." >&2; fi
  rm -rf "$WORK"
  exit "$code"
}
trap finish EXIT

alarms_calm() {
  local ringing
  ringing=$(aws cloudwatch describe-alarms --alarm-names "${ALARMS[@]}" --state-value ALARM --query 'MetricAlarms[].AlarmName' --output text)
  [[ -z "$ringing" ]] || { echo "In alarm: $ringing" >&2; return 1; }
}
# wait_for <step> <minutes>: 0 once the deployment gets there
wait_for() {
  local want=$1 until now shown=""
  until=$((SECONDS + $2 * 60))
  while ((SECONDS < until)); do
    now=$(step)
    if [[ "${now%% *}" == "$want" || ("$want" == bake && "$now" == finished) ]]; then return 0; fi
    if [[ "$now" == failed || "$now" == finished ]]; then echo "ECS ended the deployment: $(status)" >&2; return 1; fi
    if [[ "$(status)" != "$shown" ]]; then shown=$(status); echo "  $shown"; fi
    alarms_calm || return 1
    sleep 10
  done
  echo "Not ready after $2 minutes" >&2
  return 1
}
task() { "$HERE/ecs-run.sh" "$@" 2>&1 | node "$HERE/redact.mjs"; }
# Registers a copy of a task definition with the new image; prints the new one's ARN
register() {
  aws ecs describe-task-definition --task-definition "$1" --include TAGS --output json \
    | node "$HERE/deploy-lib.mjs" revision "$IMAGE_TAG" >"$WORK/task.json"
  aws ecs register-task-definition --cli-input-json "file://$WORK/task.json" --query 'taskDefinition.taskDefinitionArn' --output text
}

# ── What's running, and what should be ───────────────────────────────────────────────
current=$(aws ecs describe-services --cluster "$NAME" --services app \
  --query "services[?status=='ACTIVE'] | [0].taskDefinition" --output text 2>"$WORK/err") || {
  grep -q ClusterNotFoundException "$WORK/err" || { cat "$WORK/err" >&2; exit 1; }
  current=None
}
if [[ "$current" == None ]]; then
  echo "Staging is down; nothing to deploy to. The next \"up\" uses the newest images."
  note "Staging is down: nothing to deploy to."
  exit 0
fi
running=$(aws ecs describe-task-definition --task-definition "$current" --query 'taskDefinition.containerDefinitions[0].image' --output text)
running=${running##*:}

chosen=${IMAGE_TAG:-}
IMAGE_TAG=${chosen:-$(aws ecr describe-images --repository-name aurelia-app --no-paginate \
  --query 'sort_by(imageDetails, &imagePushedAt)[-1].imageTags[0]' --output text)}
[[ "$IMAGE_TAG" =~ ^[0-9a-f]{40}$ ]] || { echo "The image tag must be a full commit SHA" >&2; exit 2; }
if [[ "$running" == "$IMAGE_TAG" ]]; then
  echo "Staging already runs $IMAGE_TAG."
  note "Staging already runs \`${IMAGE_TAG:0:12}\`."
  exit 0
fi
for repo in aurelia-app aurelia-tools; do
  aws ecr describe-images --repository-name "$repo" --image-ids imageTag="$IMAGE_TAG" >/dev/null \
    || { echo "$repo has no image for $IMAGE_TAG" >&2; exit 1; }
done
git merge-base --is-ancestor "$IMAGE_TAG" origin/main || { echo "$IMAGE_TAG isn't on main" >&2; exit 1; }
forward=true
if ! git merge-base --is-ancestor "$running" "$IMAGE_TAG"; then
  # Two builds can finish out of order; going back takes someone choosing it
  [[ -n "$chosen" ]] || { echo "The newest image is older than what's running; nothing to do."; exit 0; }
  forward=false
fi
echo "Deploying ${IMAGE_TAG:0:12} over ${running:0:12}"
alarms_calm || { echo "Not deploying on top of an existing problem" >&2; exit 1; }

# ── Migrations ────────────────────────────────────────────────────────────────────────
smoke_family=$(register "$NAME-smoke")
migrated=""
if $forward && ! git diff --quiet "$running" "$IMAGE_TAG" -- prisma/migrations; then
  echo "== New migrations"
  git diff --name-only "$running" "$IMAGE_TAG" -- prisma/migrations
  migrated="$NAME-premigrate-$(date -u +%Y%m%d-%H%M%S)"
  echo "Snapshot first: $migrated"
  aws rds create-db-snapshot --db-instance-identifier "$NAME" --db-snapshot-identifier "$migrated" --query 'DBSnapshot.Status' --output text
  aws rds wait db-snapshot-available --db-snapshot-identifier "$migrated"
  register "$NAME-migrate" >/dev/null
  if ! task migrate; then
    echo "The migration failed, so nothing was deployed: ${running:0:12} is still serving. The database from before it is in $migrated; see docs/RUNBOOK.md." >&2
    note "### Migration failed; nothing deployed"
    note "The old version is still serving. Database from before the migration: \`$migrated\`"
    exit 1
  fi
fi

# ── The new version beside the old one ────────────────────────────────────────────────
echo "== Start the new version"
new=$(register "$current")
node -e '
  const [minutes, ...alarmNames] = process.argv.slice(1);
  console.log(JSON.stringify({
    strategy: "BLUE_GREEN", maximumPercent: 200, minimumHealthyPercent: 100, bakeTimeInMinutes: Number(minutes),
    lifecycleHooks: [{ targetType: "PAUSE", lifecycleStages: ["POST_TEST_TRAFFIC_SHIFT"], timeoutConfiguration: { timeoutInMinutes: 15, action: "ROLLBACK" } }],
    alarms: { alarmNames, enable: true, rollback: true },
  }))' "$BAKE_MINUTES" "${ALARMS[@]}" >"$WORK/deployment.json"
before=$(aws ecs list-service-deployments --cluster "$NAME" --service app --query 'serviceDeployments[].serviceDeploymentArn' --output text)
aws ecs update-service --cluster "$NAME" --service app --task-definition "$new" \
  --deployment-configuration "file://$WORK/deployment.json" --query 'service.status' --output text
for _ in $(seq 30); do
  for arn in $(aws ecs list-service-deployments --cluster "$NAME" --service app --query 'serviceDeployments[].serviceDeploymentArn' --output text); do
    [[ " ${before//$'\t'/ } " == *" $arn "* ]] || deployment=$arn
  done
  [[ -z "$deployment" ]] || break
  sleep 4
done
[[ -n "$deployment" ]] || { echo "ECS didn't start a deployment" >&2; exit 1; }
wait_for test 15

echo "== Smoke test on the test listener (visitors still see the old version)"
echo "with ${smoke_family##*/}"
task smoke --test-listener

echo "== Move visitors over"
now=$(step)
[[ "$now" == test\ * ]] || { echo "The pause is over: $(status)" >&2; exit 1; }
aws ecs continue-service-deployment --service-deployment-arn "$deployment" --hook-id "${now#test }" --action CONTINUE --output text >/dev/null
wait_for bake 10

echo "== Smoke test through CloudFront, then watch for $BAKE_MINUTES minutes"
task smoke
wait_for finished $((BAKE_MINUTES + 15))
deployment="" # finished: nothing to roll back

live=$(aws ecs describe-services --cluster "$NAME" --services app --query 'services[0].taskDefinition' --output text)
[[ "$live" == "$new" ]] || { echo "ECS says it's done, but the service runs ${live##*/}" >&2; exit 1; }
echo "Deployed ${IMAGE_TAG:0:12}"
note "### Deployed to staging"
note "- **Version:** \`${IMAGE_TAG:0:12}\` (was \`${running:0:12}\`)"
if [[ -n "$migrated" ]]; then note "- **Migrated;** snapshot from before: \`$migrated\`"; fi
