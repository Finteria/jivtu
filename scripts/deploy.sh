#!/usr/bin/env bash
# Test, push and deploy Grand Prix des Sons to jiv.sajit.ch on this machine.
# usage: scripts/deploy.sh                  deploy the current commit on main
#        scripts/deploy.sh <sha>            roll back to an earlier deployed image (jiv-apps:<sha>)
set -euo pipefail
cd "$(dirname "$0")/.."

NAME=jiv-apps
NETWORK=web
DOMAIN=jiv.sajit.ch
KEEP_IMAGES=5

run() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  docker run -d --name "$NAME" --restart unless-stopped --network "$NETWORK" "$1" >/dev/null
}

# Through the edge Caddy (the edge container, see ~/edge/README.md), exactly as Cloudflare reaches us.
# With a version, the page must also carry that build's stamp (see Dockerfile), proving the new image is the one serving.
live_ok() {
  local expect="<title>"
  [ -n "${1:-}" ] && expect="game.js?v=$1"
  for _ in $(seq 20); do
    curl -sf -H "Host: $DOMAIN" http://127.0.0.1/ | grep -qF "$expect" && return 0
    sleep 0.5
  done
  return 1
}

if [ -n "${1:-}" ]; then
  IMAGE=$NAME:$1
  docker image inspect "$IMAGE" >/dev/null 2>&1 || { echo "No image $IMAGE. Available:"; docker images "$NAME"; exit 1; }
  echo "== Rolling back to $IMAGE"
  run "$IMAGE"
  live_ok && echo "== Live: https://$DOMAIN ($1)" || { echo "!! Live check failed"; exit 1; }
  exit 0
fi

# 1. Only committed code on main gets deployed
BRANCH=$(git branch --show-current)
[ "$BRANCH" = main ] || { echo "Deploy from main (now on $BRANCH)"; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "Uncommitted changes, commit them first:"; git status --short; exit 1; }
SHA=$(git rev-parse --short HEAD)
IMAGE=$NAME:$SHA

# 2. Build and test the exact image that will go live
echo "== Building $IMAGE"
docker build -q --build-arg VERSION="$SHA" -t "$IMAGE" . >/dev/null
IMAGE=$IMAGE scripts/test.sh

# 3. Push
if git remote get-url origin >/dev/null 2>&1; then
  echo "== Pushing to GitHub"
  git push origin main
else
  echo "== warning: no 'origin' remote yet, skipping the push"
fi

# 4. Swap the live container, rolling back if the live check fails
PREVIOUS=$(docker inspect -f '{{.Config.Image}}' "$NAME" 2>/dev/null || true)
echo "== Deploying $IMAGE (was: ${PREVIOUS:-nothing})"
run "$IMAGE"
if ! live_ok "$SHA"; then
  echo "!! Live check failed"
  if [ -n "$PREVIOUS" ]; then echo "== Rolling back to $PREVIOUS"; run "$PREVIOUS"; fi
  exit 1
fi
echo "== Live: https://$DOMAIN ($SHA)"
curl -sf -o /dev/null "https://$DOMAIN/" && echo "   reachable over https" \
  || echo "   warning: https://$DOMAIN/ is not reachable from here (Cloudflare or DNS?)"

# 5. Keep the newest $KEEP_IMAGES images for rollbacks
docker images "$NAME" --format '{{.Tag}}' | grep -v '^test$' | tail -n +$((KEEP_IMAGES + 1)) \
  | xargs -r -I{} docker rmi "$NAME:{}" >/dev/null 2>&1 || true
