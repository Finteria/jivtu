#!/usr/bin/env bash
# Run every test: static checks, then the built site in headless Chrome.
# usage: scripts/test.sh                            builds jiv-apps:test and tests a throwaway container
#        IMAGE=jiv-apps:<sha> scripts/test.sh    tests an image that's already built (used by deploy.sh)
# Screenshots of every screen land in .test-shots/
set -euo pipefail
cd "$(dirname "$0")/.."

NETWORK=web
CHROME_IMAGE=zenika/alpine-chrome:with-puppeteer
CANDIDATE=jiv-apps-test

echo "== Static checks"
node --test "tests/*.test.mjs"

if [ -z "${IMAGE:-}" ]; then
  IMAGE=jiv-apps:test
  echo "== Building $IMAGE"
  docker build -q --build-arg VERSION=test -t "$IMAGE" . >/dev/null
fi

echo "== Browser checks ($IMAGE)"
docker rm -f "$CANDIDATE" >/dev/null 2>&1 || true
trap 'docker rm -f "$CANDIDATE" >/dev/null 2>&1 || true' EXIT
docker run -d --name "$CANDIDATE" --network "$NETWORK" "$IMAGE" >/dev/null
for _ in $(seq 20); do
  docker exec "$CANDIDATE" wget -q -O /dev/null http://localhost/ 2>/dev/null && break
  sleep 0.5
done

rm -rf .test-shots && mkdir -p .test-shots
docker run --rm --network "$NETWORK" --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -e BASE_URL="http://$CANDIDATE/" -e SHOTS=/shots -e NODE_PATH=/usr/src/app/node_modules \
  -v "$PWD/tests:/tests:ro" -v "$PWD/.test-shots:/shots" \
  --entrypoint node "$CHROME_IMAGE" /tests/browser.cjs
echo "Screenshots: $PWD/.test-shots/"
