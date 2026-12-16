#!/usr/bin/env bash
# Builds the sanitized tree's Web image and smoke-tests it on an internal Docker network.
# Usage: scripts/docker-smoke.sh <out-dir>
#
# Steps: build `coder-harness:ci` from <out-dir>; create the internal network ch-smoke-<random>
# (no outbound route); run the image as container `ch-smoke` with
# CODER_HARNESS_TRUSTED_HOSTS=ch-smoke; wait up to 120s for the tokenized startup URL in its log;
# wait up to 120s for the image HEALTHCHECK to report `healthy`; from a curlimages/curl container on the same network, open that URL through the `ch-smoke`
# authority and require HTTP 200 with the <title> of apps/web/index.html; create a Session through
# POST /api/session/create with no provider configured and require success; then require a log
# without DNS or connection failures to a non-local host and without inactive plugin entries.
# The container and network are always removed.
#
# The client build records the source commit: DSH_CLIENT_COMMIT_HASH, else `git rev-parse HEAD`
# of the repository rooted at <out-dir>/.git (gate.sh creates it); a parent repository is never used. Extra `docker build` flags can be passed through
# SMOKE_BUILD_FLAGS and extra `docker run` flags through SMOKE_RUN_FLAGS.
# Exits 0 only when every check passes; the container log, token redacted, is written to <out-dir>.smoke.log.
set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "usage: $0 <out-dir>" >&2
  exit 2
fi
out="$(cd "$1" && pwd -P)"
if [ ! -f "$out/Dockerfile" ] || [ ! -f "$out/apps/web/index.html" ]; then
  echo "not a sanitized tree with a Dockerfile: $out" >&2
  exit 2
fi
log_file="$out.smoke.log"
image=coder-harness:ci
name=ch-smoke
port=3080
curl_image=curlimages/curl:8.24.0

if [ -n "${DSH_CLIENT_COMMIT_HASH:-}" ]; then
  commit="$DSH_CLIENT_COMMIT_HASH"
elif [ -d "$out/.git" ] && [ "$(git -C "$out" rev-parse --git-dir 2>/dev/null)" = .git ]; then
  commit="$(git -C "$out" rev-parse HEAD)"
else
  echo "no commit for the client build: set DSH_CLIENT_COMMIT_HASH or create $out/.git (scripts/gate.sh does)" >&2
  exit 2
fi
title="$(sed -n 's:.*<title>\(.*\)</title>.*:\1:p' "$out/apps/web/index.html" | head -n 1)"
if [ -z "$title" ]; then
  echo "no <title> in $out/apps/web/index.html" >&2
  exit 2
fi

network="ch-smoke-$(od -An -N4 -tx1 /dev/urandom | tr -d ' \n')"
started=false
# The saved log has the launch token redacted.
save_log() {
  docker logs "$name" 2>&1 | sed -E 's/([?&]token=)[^[:space:]&]+/\1REDACTED/g' >"$log_file" || true
}
cleanup() {
  if [ "$started" = true ]; then save_log; fi
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
}
trap cleanup EXIT
rm -f "$log_file"
fail() {
  echo "smoke: FAIL: $*" >&2
  exit 1
}

# shellcheck disable=SC2086 # SMOKE_BUILD_FLAGS is a deliberately word-split flag list.
docker build --build-arg DSH_CLIENT_COMMIT_HASH="$commit" -t "$image" ${SMOKE_BUILD_FLAGS:-} "$out"

docker rm -f "$name" >/dev/null 2>&1 || true
docker network create --internal "$network" >/dev/null
# shellcheck disable=SC2086 # SMOKE_RUN_FLAGS is a deliberately word-split flag list.
docker run -d --name "$name" --network "$network" -e CODER_HARNESS_TRUSTED_HOSTS="$name" ${SMOKE_RUN_FLAGS:-} "$image" >/dev/null
started=true

url=''
for _ in $(seq 1 120); do
  url="$(docker logs "$name" 2>&1 | grep -oE 'https?://[^[:space:]]+[?&]token=[^[:space:]]+' | head -n 1 || true)"
  [ -n "$url" ] && break
  if [ "$(docker inspect -f '{{.State.Running}}' "$name")" != true ]; then
    fail "container exited before printing the startup URL; log: $log_file"
  fi
  sleep 1
done
if [ -z "$url" ]; then
  fail "no startup URL in the log within 120s; log: $log_file"
fi
echo "smoke: startup URL printed (token redacted): ${url%%\?*}"

health=''
for _ in $(seq 1 120); do
  health="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{end}}' "$name")"
  case "$health" in
    healthy) break ;;
    unhealthy) fail "HEALTHCHECK reported unhealthy; log: $log_file" ;;
    '') fail "the image declares no HEALTHCHECK" ;;
  esac
  sleep 1
done
[ "$health" = healthy ] || fail "HEALTHCHECK not healthy within 120s (last: $health); log: $log_file"
echo "smoke: HEALTHCHECK reports healthy"

# Reach the server by container name, so the requests exercise the --trusted-host entry. One curl
# container runs both requests so they share the cookie jar: the token exchange and page, then a
# Session creation with no provider configured (C4), which must succeed.
origin="http://$name:$port"
probe="$(docker run --rm --network "$network" --entrypoint sh "$curl_image" -c '
  set -e
  curl -sS -L -c /tmp/jar -b /tmp/jar -o /tmp/page -w "%{http_code}\n" "$1"
  curl -sS -b /tmp/jar -H "content-type: application/json" -H "origin: $2" -o /tmp/create -w "%{http_code}\n" \
    -d "{\"type\":\"client-request\",\"rpcId\":\"smoke-1\",\"method\":\"session/create\",\"payload\":{\"args\":{\"request\":{\"cwd\":\"/workspace\"}}}}" \
    "$2/api/session/create"
  echo "--page--"; cat /tmp/page; echo; echo "--create--"; cat /tmp/create; echo
' sh "$origin/${url#*://*/}" "$origin")" || fail "curl could not reach the server"
page_status="$(sed -n 1p <<<"$probe")"
create_status="$(sed -n 2p <<<"$probe")"
body="$(sed -n '/^--page--$/,/^--create--$/p' <<<"$probe")"
create="$(sed -n '/^--create--$/,$p' <<<"$probe" | sed 1d)"
[ "$page_status" = 200 ] || fail "startup URL answered HTTP $page_status, expected 200"
grep -qF "<title>$title</title>" <<<"$body" || fail "page body lacks <title>$title</title>"
echo "smoke: page served with <title>$title</title>"
[ "$create_status" = 200 ] || fail "session/create answered HTTP $create_status: $create"
grep -qE '"ok":true.*"sessionId":"' <<<"$create" || fail "session/create did not create a Session: $create"
echo "smoke: session/create succeeded with no provider configured"

save_log
egress="$(grep -E 'ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNREFUSED' "$log_file" \
  | grep -vE '127\.0\.0\.1|localhost|\[::1\]|::1' || true)"
[ -z "$egress" ] || fail "the log shows network failures to non-local hosts:"$'\n'"$egress"
echo "smoke: no outbound connection failures in the log"
inactive="$(grep -E 'did not activate|pending \(waiting for service' "$log_file" || true)"
[ -z "$inactive" ] || fail "startup left plugins inactive:"$'\n'"$inactive"
echo "smoke: every plugin entry activated"
echo "smoke: PASS"
