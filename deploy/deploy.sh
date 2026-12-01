#!/usr/bin/env bash
set -euo pipefail

env=${1:?usage: deploy.sh <env> <image:tag>}
new=${2:?usage: deploy.sh <env> <image:tag>}
cd "${DEPLOY_ROOT:-/opt/job-matcher-web}/$env"

record=docker-compose.override.yml

write_record() { # <image> <previous>
  cat > "$record" <<EOF
# Written by each deploy (deploy/deploy.sh): the image this stack runs, and the one before it.
# previous: $2
services:
  web:
    image: $1
EOF
}

previous=$(sed -n 's/^    image: //p' "$record" 2>/dev/null || true)
if [ -z "$previous" ]; then
  previous=$(docker ps --filter "label=com.docker.compose.project=job-matcher-web-$env" \
    --filter label=com.docker.compose.service=web --format '{{.Image}}' | head -n 1 || true)
fi

write_record "$new" "$previous"
if docker compose pull && docker compose up -d --wait --remove-orphans; then
  docker image prune -f
  exit 0
fi

if [ -z "$previous" ] || [ "$previous" = "$new" ]; then
  echo "::error::$new did not turn healthy, and there is no earlier image to go back to." >&2
  exit 1
fi
echo "::error::$new did not turn healthy; going back to $previous." >&2
write_record "$previous" "$new, which did not turn healthy"
docker compose up -d --wait --remove-orphans ||
  echo "::error::$previous did not turn healthy either." >&2
exit 1
