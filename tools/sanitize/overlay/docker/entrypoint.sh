#!/bin/sh
# Container entry point for the Coder-Harness Web UI.
#
# Starts `cdh web` on port ${PORT:-3080} without opening a browser. The product rejects wildcard
# listen addresses (`0.0.0.0`, `::`), so the listener binds the container's first interface
# address from `hostname -i`; Docker port publishing forwards to that address. Set
# CODER_HARNESS_HOST to bind another concrete local address.
#
# Environment:
#   PORT                         listen port (default 3080)
#   CODER_HARNESS_HOST           concrete bind address (default: first `hostname -i` address)
#   CODER_HARNESS_TRUSTED_HOSTS  comma-separated authorities passed as repeated --trusted-host
#   CODER_HARNESS_PUBLIC_URL     advertised root passed as --public-url (optional)
#
# Extra arguments are appended to the `cdh web` command line.
# `entrypoint.sh healthcheck` exits 0 when the listener answers any HTTP response.
set -eu

port="${PORT:-3080}"
host="${CODER_HARNESS_HOST:-$(hostname -i | awk '{print $1}')}"
if [ -z "$host" ]; then
  echo "entrypoint: no bind address: hostname -i printed nothing; set CODER_HARNESS_HOST" >&2
  exit 1
fi

if [ "${1:-}" = "healthcheck" ]; then
  case "$host" in
    *:*) authority="[$host]:$port" ;;
    *) authority="$host:$port" ;;
  esac
  exec node -e '
    fetch(process.argv[1], { redirect: "manual", signal: AbortSignal.timeout(5000) })
      .then(() => process.exit(0), (error) => { console.error(String(error)); process.exit(1) })
  ' "http://$authority/"
fi

set -- --host "$host" --port "$port" --no-open "$@"
if [ -n "${CODER_HARNESS_PUBLIC_URL:-}" ]; then
  set -- "$@" --public-url "$CODER_HARNESS_PUBLIC_URL"
fi
old_ifs="$IFS"
IFS=,
# The list is split unquoted; -f keeps an entry such as `*` from expanding to file names.
set -f
for trusted in ${CODER_HARNESS_TRUSTED_HOSTS:-}; do
  trusted="$(printf '%s' "$trusted" | tr -d '[:space:]')"
  if [ -n "$trusted" ]; then
    set -- "$@" --trusted-host "$trusted"
  fi
done
set +f
IFS="$old_ifs"

exec cdh web "$@"
