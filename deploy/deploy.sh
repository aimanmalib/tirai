#!/usr/bin/env bash
# Deploy Tirai as one container behind the host's reverse proxy (pattern from Mentari's deploy.sh, Apache-2.0).
#   deploy/deploy.sh             build HEAD from a clean `git archive`, run it, install the route, verify
#   deploy/deploy.sh --rollback  run the previous image again (held by the stopped `tirai-undo` container)
#   deploy/deploy.sh --status    container, tags and the public health code
set -euo pipefail
cd "$(dirname "$0")"
[ -r hos.env ] || { echo "deploy/hos.env missing (copy deploy/hos.env.example)"; exit 1; }
# shellcheck disable=SC1091
. ./hos.env
: "${TIRAI_DOMAIN:?}" "${TIRAI_NETWORK:?}" "${TIRAI_SECRETS_DIR:?}" "${TIRAI_DATA_DIR:?}" "${TIRAI_VIDEO_DIR:?}" "${PROXY_CONTAINER:?}" "${PROXY_DYNAMIC_DIR:?}" "${CERT_RESOLVER:?}"
BUILD_CMD=${BUILD_CMD:-docker build}
MIN_FREE_GB=${MIN_FREE_GB:-15}
export TIRAI_NETWORK TIRAI_SECRETS_DIR TIRAI_DATA_DIR TIRAI_VIDEO_DIR
DC="docker compose -f compose.yaml"
URL="https://$TIRAI_DOMAIN"
HOLDER=tirai-undo

dns_ok() { getent ahosts "$TIRAI_DOMAIN" >/dev/null; }
health_code() { curl -s -m 20 -o /dev/null -w '%{http_code}' "$URL/healthz" || true; }

hold_previous() {
  local prev id=${1:-}
  prev=$(cat PREVIOUS_TAG 2>/dev/null) || { echo "note: first deploy, no rollback image yet"; return 0; }
  [ -n "$id" ] || id=$(docker image inspect -f '{{.Id}}' "tirai:$prev" 2>/dev/null) || id=""
  [ -n "$id" ] || { echo "WARNING: rollback image tirai:$prev not found" >&2; return 1; }
  docker rm -f "$HOLDER" >/dev/null 2>&1 || true
  docker tag "$id" "tirai:$prev"
  docker create --name "$HOLDER" --network none --restart no --label "tirai.tag=$prev" "tirai:$prev" >/dev/null
  echo "rollback image held: tirai:$prev"
}

case "${1:-}" in
  --status)
    $DC ps; echo "current $(cat CURRENT_TAG 2>/dev/null || echo -) · previous $(cat PREVIOUS_TAG 2>/dev/null || echo -)"
    echo "public /healthz $(health_code)"; exit 0 ;;
  --rollback)
    TAG=$(cat PREVIOUS_TAG 2>/dev/null) || { echo "no PREVIOUS_TAG"; exit 1; }
    if ! docker image inspect "tirai:$TAG" >/dev/null 2>&1; then
      id=$(docker inspect -f '{{.Image}}' "$HOLDER" 2>/dev/null) || { echo "image tirai:$TAG is gone"; exit 1; }
      docker tag "$id" "tirai:$TAG"
    fi
    [ -r CURRENT_TAG ] && cp CURRENT_TAG PREVIOUS_TAG ;;
  "")
    dns_ok || { echo "$TIRAI_DOMAIN does not resolve: create the DNS record first"; exit 1; }
    [ -z "$(git -C .. status --porcelain)" ] || { echo "working tree not clean: commit first (the image is built from HEAD)"; exit 1; }
    free=$(df -BG --output=avail / | tail -1 | tr -dc 0-9)
    [ "$free" -ge "$MIN_FREE_GB" ] || { echo "less than ${MIN_FREE_GB} GB free on /, stopping"; exit 1; }
    TAG=$(git -C .. rev-parse --short HEAD)-$(date -u +%Y%m%d%H%M)
    ctx=$(mktemp -d); trap 'rm -rf "$ctx"' EXIT
    git -C .. archive HEAD | tar -x -C "$ctx"
    $BUILD_CMD -t "tirai:$TAG" "$ctx"
    [ -r CURRENT_TAG ] && cp CURRENT_TAG PREVIOUS_TAG ;;
  *) echo "usage: deploy.sh [--rollback|--status]"; exit 2 ;;
esac

old_id=$(docker inspect -f '{{.Image}}' tirai 2>/dev/null || true)
[ -r "$TIRAI_SECRETS_DIR/accounts.json" ] || { echo "$TIRAI_SECRETS_DIR/accounts.json missing"; exit 1; }
install -d -m 0755 "$TIRAI_DATA_DIR" "$TIRAI_VIDEO_DIR"
TIRAI_TAG=$TAG $DC up -d --force-recreate tirai
echo "$TAG" > CURRENT_TAG

route=$(mktemp)
sed -e "s|@DOMAIN@|$TIRAI_DOMAIN|g" -e "s|@CERT_RESOLVER@|$CERT_RESOLVER|g" traefik.yaml.tmpl > "$route"
docker cp "$route" "$PROXY_CONTAINER:$PROXY_DYNAMIC_DIR/tirai.yaml"; rm -f "$route"

for _ in $(seq 30); do [ "$(docker inspect -f '{{.State.Health.Status}}' tirai)" = healthy ] && break; sleep 3; done
no_rollback=0; hold_previous "$old_id" || no_rollback=1
docker images tirai --format '{{.Tag}}' | grep -vxF -e "$TAG" -e "$(cat PREVIOUS_TAG 2>/dev/null || echo -)" \
  | sed 's/^/tirai:/' | xargs -r docker rmi >/dev/null 2>&1 || true

code=000
for _ in $(seq 6); do code=$(health_code); [ "$code" = 200 ] && break; sleep 10; done
echo "tag $TAG · public /healthz $code"
[ "$code" = 200 ] || { echo "public health is not 200 yet; undo with deploy/deploy.sh --rollback"; exit 1; }
[ "$no_rollback" = 0 ] || { echo "live, but no rollback image is held"; exit 1; }
