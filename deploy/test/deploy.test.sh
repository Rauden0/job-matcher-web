#!/usr/bin/env bash
set -euo pipefail

script="$(cd "$(dirname "$0")/.." && pwd)/deploy.sh"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin"

# The stand-in: `compose up` fails for an image listed in FAIL_IMAGES and otherwise makes it
# the running one; `compose pull` fails with FAIL_PULL; `ps` prints the running image.
cat > "$work/bin/docker" <<'STUB'
#!/usr/bin/env bash
echo "$*" >> "$STATE/calls"
case "$1" in
  ps) cat "$STATE/running" 2>/dev/null || true ;;
  compose)
    image=$(sed -n 's/^    image: //p' docker-compose.override.yml)
    case "$2" in
      pull) [ -z "${FAIL_PULL:-}" ] || exit 1 ;;
      up)
        case " ${FAIL_IMAGES:-} " in *" $image "*) exit 1 ;; esac
        echo "$image" > "$STATE/running" ;;
    esac ;;
esac
STUB
chmod +x "$work/bin/docker"
export PATH="$work/bin:$PATH" DEPLOY_ROOT="$work/root"

failures=0
check() { # <description> <expected> <actual>
  if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: expected '$2', got '$3'"; failures=$((failures + 1)); fi
}
fresh() { # a new server state, optionally with a container already running <image>
  export STATE="$work/state-$RANDOM"
  mkdir -p "$STATE" "$DEPLOY_ROOT/staging"
  rm -f "$DEPLOY_ROOT/staging/docker-compose.override.yml"
  if [ -n "${1:-}" ]; then echo "$1" > "$STATE/running"; fi
}
deploy() { "$script" staging "$1" > /dev/null 2>&1 && echo 0 || echo 1; }
recorded() { sed -n 's/^    image: //p' "$DEPLOY_ROOT/staging/docker-compose.override.yml"; }
running() { cat "$STATE/running"; }

fresh
check "a first deploy succeeds" 0 "$(deploy img:a)"
check "it records the image" img:a "$(recorded)"
check "the next deploy succeeds" 0 "$(deploy img:b)"
check "it records the image it replaced" "# previous: img:a" "$(sed -n 2p "$DEPLOY_ROOT/staging/docker-compose.override.yml")"

export FAIL_IMAGES=img:bad
check "a deploy that does not turn healthy fails" 1 "$(deploy img:bad)"
check "it goes back to the image before" img:b "$(running)"
check "and records that one again" img:b "$(recorded)"

fresh img:old
check "with no record yet, a failed deploy fails" 1 "$(deploy img:bad)"
check "and goes back to the image the container ran" img:old "$(running)"

fresh
check "with nothing to go back to, a failed deploy just fails" 1 "$(deploy img:bad)"
unset FAIL_IMAGES

fresh img:old
check "a deploy whose pull fails" 1 "$(FAIL_PULL=1 deploy img:new)"
check "keeps the image that ran" img:old "$(recorded)"

[ "$failures" -eq 0 ] || { echo "$failures failed"; exit 1; }
