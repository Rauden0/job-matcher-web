#!/usr/bin/env bash
set -euo pipefail

image=${1:?usage: smoke.sh <image> (needs docker and curl)}
here=$(cd "$(dirname "$0")" && pwd)
id="jmw-smoke-$$"
failures=0

cleanup() {
  docker rm -f "$id-web" "$id-direct" "$id-api" >/dev/null 2>&1 || true
  docker network rm "$id" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker network create "$id" >/dev/null
# Requests from this host reach a published port through Docker, from the network's gateway:
# the stand-in for the TLS edge in front.
edge=$(docker network inspect -f '{{range .IPAM.Config}}{{.Gateway}}{{end}}' "$id")
# The image itself is nginx, so it doubles as the echo server.
docker run -d --name "$id-api" --network "$id" --network-alias echo-api \
  -v "$here/echo.conf:/etc/echo.conf:ro" --entrypoint nginx "$image" -g 'daemon off;' -c /etc/echo.conf >/dev/null
# Read-only like the compose file, with a /tmp smaller than one CV file: an upload spooled to
# disk fails.
docker run -d --name "$id-web" --network "$id" -p 127.0.0.1::8080 -e EDGE_PROXY_IP="$edge" \
  --read-only --tmpfs /tmp:size=2m,uid=101,gid=101,mode=0700 --tmpfs /etc/nginx/conf.d:size=1m,uid=101,gid=101,mode=0755 \
  -e API_UPSTREAM=http://echo-api:8080 "$image" >/dev/null
# The image's default: no edge in front.
docker run -d --name "$id-direct" --network "$id" -p 127.0.0.1::8080 \
  -e API_UPSTREAM=http://echo-api:8080 "$image" >/dev/null

base="http://$(docker port "$id-web" 8080/tcp | head -n1)"
direct="http://$(docker port "$id-direct" 8080/tcp | head -n1)"
for url in "$base" "$direct"; do
  for _ in $(seq 50); do
    curl -fsS "$url/healthz" >/dev/null 2>&1 && break
    sleep 0.2
  done
done

check() { # name, haystack, extended regex
  if grep -Eq -- "$3" <<<"$2"; then
    echo "ok   $1"
  else
    echo "FAIL $1: expected /$3/ in:"; sed 's/^/     /' <<<"$2"
    failures=$((failures + 1))
  fi
}

ip='[0-9]+(\.[0-9]+){3}'
forwarded="xff=\[$ip\] proto=\[http\] host=\[[^]]+\] real=\[$ip\]"
check 'POST /api/chat forwards the client' \
  "$(curl -fsS -X POST -H 'Content-Type: application/json' -d '{}' "$base/api/chat")" "^uri=\[/chat\] $forwarded"
check 'GET /api/jobs/search forwards the client' \
  "$(curl -fsS "$base/api/jobs/search?q=nurse")" "^uri=\[/jobs/search\?q=nurse\] $forwarded"
check 'the client the edge saw is the one address the API gets' \
  "$(curl -fsS -H 'X-Forwarded-For: 203.0.113.7' -X POST -d '{}' "$base/api/chat")" 'xff=\[203\.0\.113\.7\] .*real=\[203\.0\.113\.7\]'
check 'what a client wrote before the edge entry is dropped' \
  "$(curl -fsS -H 'X-Forwarded-For: 198.51.100.9, 203.0.113.7' "$base/api/jobs/search?q=nurse")" 'xff=\[203\.0\.113\.7\] '
check 'a client-sent X-Client-Id never reaches the API' \
  "$(curl -fsS -H 'X-Client-Id: spoofed' "$base/api/jobs/search?q=nurse")" 'client_id=\[\]'
without_edge=$(curl -fsS -H 'X-Forwarded-For: 203.0.113.7' -X POST -d '{}' "$direct/api/chat")
check 'without an edge in front the API gets the peer' "$without_edge" "xff=\[$ip\] "
check 'without an edge in front a client cannot pick its address' "$(grep -c '203\.0\.113\.7' <<<"$without_edge" || true)" '^0$'

rid='[0-9a-f]{32}'
traced=$(curl -fsS -D - -H 'X-Request-ID: chosen-by-client' "$base/api/jobs/search?q=nurse")
sent=$(grep -Eo "request_id=\[$rid\]" <<<"$traced" | grep -Eo "$rid" || true)
check "the API gets nginx's request id, not one the client chose" "$traced" "request_id=\[$rid\]"
check 'the response carries that request id, once' \
  "$(grep -i '^x-request-id:' <<<"$traced" | tr -d '\r' | sed 's/^[^:]*: //' | paste -sd, -)" "^${sent:-none}\$"
big=$(head -c $((7 * 1024 * 1024)) /dev/zero | curl -sS -D - -o /dev/null -X POST \
  -H 'Content-Type: multipart/form-data; boundary=x' --data-binary @- "$base/api/cv/file")
check 'an error nginx answers itself carries a request id' "$big" "^[Xx]-[Rr]equest-[Ii][Dd]: $rid"

# The API builds its sign-in URLs from PUBLIC_BASE_URL and reads no prefix header.
check 'the API is told no prefix it would not read' "$(curl -fsS "$base/api/jobs/search?q=nurse")" 'prefix=\[\] '
check 'the path reaches the API still encoded' "$(curl -fsS "$base/api/cv/a%2Fb%3Fx?k=1")" '^uri=\[/cv/a%2Fb%3Fx\?k=1\]'
check 'an encoded /api prefix is refused' "$(curl -sS -o /dev/null -w '%{http_code}' "$base/%61pi/jobs/search")" '^400$'

status() { # method, path, sent as it is (curl would resolve ../ itself)
  curl -sS --path-as-is -o /dev/null -w '%{http_code}' -X "$1" "$base$2"
}
for path in /api/cv /api/cv/c0ffee00 /api/jobs/1 /api/readyz /api/auth/providers; do
  check "GET $path reaches the API" "$(curl -fsS "$base$path")" "^uri=\[${path#/api}\] "
done
check 'DELETE /api/cv/<id> reaches the API' "$(curl -fsS -X DELETE "$base/api/cv/c0ffee00")" '^uri=\[/cv/c0ffee00\] '
for path in /api/ /api/docs /api/redoc /api/openapi.json /api/metrics /api/healthz /api/jobs /api/auth /api/cv/../docs /api/jobs/%2e%2e/openapi.json; do
  check "GET $path is not proxied" "$(status GET "$path")" '^404$'
done
check 'POST /api/ingest/postings is not proxied' "$(status POST /api/ingest/postings)" '^404$'
check 'a refused API path still gets the CSP' "$(curl -sS -D - -o /dev/null "$base/api/docs")" "^[Cc]ontent-[Ss]ecurity-[Pp]olicy: default-src 'none'"

upload() { # bytes, path
  head -c "$1" /dev/zero | curl -sS -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: multipart/form-data; boundary=x' \
    --data-binary @- "$base$2"
}
check 'POST /api/cv/file streams a 5 MiB CV past a 2 MiB /tmp' "$(upload $((5 * 1024 * 1024 + 4096)) /api/cv/file)" '^200$'
check 'POST /api/cv/file refuses far more' "$(upload $((7 * 1024 * 1024)) /api/cv/file)" '^413$'
check 'POST /api/cv keeps the small limit' "$(upload $((1024 * 1024)) /api/cv)" '^413$'

login=$(curl -sS -D - -o /dev/null "$base/api/auth/login/google?next=%2Fmatches")
check 'sign-in start is a 302 passed through' "$login" '^HTTP/1\.1 302'
check 'sign-in redirect keeps the provider Location' "$login" '^[Ll]ocation: https://provider\.example\.test/authorize\?seen=/auth/login/google\?next=%2Fmatches'
check 'sign-in keeps Set-Cookie' "$login" '^[Ss]et-[Cc]ookie: jm_oauth=abc; Path=/; HttpOnly; Secure; SameSite=Lax'
check 'sign-in is not cached' "$login" '^[Cc]ache-[Cc]ontrol: no-store'
me=$(curl -fsS -D - -o /dev/null "$base/api/auth/me")
check '/api/auth/me is not cached' "$me" '^[Cc]ache-[Cc]ontrol: no-store'
check '/api/auth/me has one Cache-Control' "$(grep -ci '^cache-control:' <<<"$me")" '^1$'
captcha=$(curl -fsS -D - "$base/api/auth/captcha")
check '/api/auth/captcha carries the site key the API publishes' "$captcha" '"turnstile_site_key": "smoke-site-key"'
check '/api/auth/captcha keeps the Cache-Control the API sets' "$captcha" '^[Cc]ache-[Cc]ontrol: public, max-age=300'
check '/api/auth/captcha has one Cache-Control' "$(grep -ci '^cache-control:' <<<"$captcha")" '^1$'

asset=$(curl -fsS "$base/" | grep -Eo '/assets/[^"]+\.js' | head -n1)
asset_headers=$(curl -fsS -D - -o /dev/null -H 'Accept-Encoding: gzip' -H 'Via: 1.1 caddy' "$base$asset")
check 'assets are cached for good' "$asset_headers" '^[Cc]ache-[Cc]ontrol: public, max-age=31536000, immutable'
check 'assets are gzipped behind the proxy' "$asset_headers" '^[Cc]ontent-[Ee]ncoding: gzip'
check 'gzip varies on Accept-Encoding' "$asset_headers" '^[Vv]ary: Accept-Encoding'
missing=$(curl -sS -D - -o /dev/null "$base/assets/missing.js")
check 'a missing asset is a 404' "$missing" '^HTTP/1\.1 404'
check 'a missing asset is not cached as immutable' "$(grep -ci immutable <<<"$missing" || true)" '^0$'
check 'root files are cached briefly' "$(curl -fsS -D - -o /dev/null "$base/favicon.svg")" '^[Cc]ache-[Cc]ontrol: public, max-age=3600'

check 'CSP on /' "$(curl -fsS -D - -o /dev/null "$base/")" "^[Cc]ontent-[Ss]ecurity-[Pp]olicy: default-src 'none'"
check 'CSP allows provider avatars' "$(curl -fsS -D - -o /dev/null "$base/")" "img-src 'self' data: https://\*\.googleusercontent\.com https://avatars\.githubusercontent\.com;"
check 'nosniff on /' "$(curl -fsS -D - -o /dev/null "$base/")" '^[Xx]-[Cc]ontent-[Tt]ype-[Oo]ptions: nosniff'

# The access log (stdout; the error log is stderr), after every request above.
access=$(docker logs "$id-web" 2>/dev/null)
check 'the access log has the path' "$access" '"GET /api/jobs/search HTTP/1\.1" 200 '
check 'the access log has the client the edge saw' "$access" '^203\.0\.113\.7 \['
check 'the access log ends with the request id' "$access" "\"curl/[^\"]*\" $rid\$"
check 'the access log has no query string' "$(grep -cE 'q=nurse|next=|k=1' <<<"$access" || true)" '^0$'

refused() { # env assignment: the container must refuse to start with it
  local code=0
  timeout 20 docker run --rm -e "$1" "$image" >/dev/null 2>&1 || code=$?
  echo "$code"
}
check 'an upstream with config syntax stops the start' "$(refused 'API_UPSTREAM=http://api:8000; return 200')" '^1$'
check 'an edge address with config syntax stops the start' "$(refused 'EDGE_PROXY_IP=10.0.0.1; return 200')" '^1$'

if ((failures)); then
  echo "$failures check(s) failed"; docker logs "$id-web" 2>&1 | tail -n 20; exit 1
fi
echo 'all checks passed'
