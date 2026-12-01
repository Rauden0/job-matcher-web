#!/bin/sh
set -eu

# These values are spliced into the nginx config as they are (envsubst): a ; would add
# directives. Refuse to start instead.

case "${API_UPSTREAM:-}" in
  http://* | https://*) ;;
  *)
    echo "$0: API_UPSTREAM must be an http(s) URL, such as http://job-matcher-api:8000" >&2
    exit 1
    ;;
esac
case "$API_UPSTREAM" in
  *[!0-9A-Za-z_.:/-]*)
    echo "$0: API_UPSTREAM may hold only a scheme, host and port" >&2
    exit 1
    ;;
esac

case "${EDGE_PROXY_IP:-}" in
  "" | *[!0-9A-Fa-f.:/]*)
    echo "$0: EDGE_PROXY_IP must be the address or subnet the TLS proxy in front connects from, such as 172.31.10.1" >&2
    exit 1
    ;;
esac
