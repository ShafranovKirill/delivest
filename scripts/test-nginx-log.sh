#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
name="delivest-log-test-$$"
config_dir=$(mktemp -d)
cleanup() {
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
  rm -rf "$config_dir"
}
trap cleanup EXIT
chmod 755 "$config_dir"

# Use the host generator's log format at a separate HTTP listener before the gateway.
sed -n "/cat > \/etc\/nginx\/conf.d\/delivest-access-log.conf <<'CONF'/,/^CONF$/p" \
  "$root/deploy/host-nginx.sh" | sed '1d;$d;s/\$delivest_log_uri/\$host_log_uri/g;s/delivest_safe/host_delivest_safe/g' \
  > "$config_dir/log-probe.conf"
cat >> "$config_dir/log-probe.conf" <<'CONF'
server {
    listen 8080;
    access_log /dev/stdout host_delivest_safe;
    proxy_set_header Host $host;
    proxy_http_version 1.1;
    location / { proxy_pass http://127.0.0.1:80; }
}
server {
    listen 4000;
    access_log off;
    location = /health { return 200; }
    location = /integrations/zvonok/probe-valid-token { return 200; }
    location /integrations/zvonok/ { return 404; }
}
CONF

docker network create "$name" >/dev/null
docker run -d --name "$name" --network "$name" \
  --network-alias server --network-alias client --network-alias s3 \
  -e PHX_HOST=api.example.test -e S3_PUBLIC_HOST=media.example.test \
  -e S3_BUCKET=media -e S3_PORT=9000 \
  -v "$root/deploy/nginx/gateway.conf.template:/etc/nginx/templates/default.conf.template:ro" \
  -v "$config_dir/log-probe.conf:/etc/nginx/conf.d/log-probe.conf:ro" \
  -p 127.0.0.1::8080 nginx:stable-alpine >/dev/null
port=$(docker port "$name" 8080/tcp | sed -n 's/.*://p' | head -1)
marker="delivest_query_secret_$$"
request() {
  curl -sS -o /dev/null -w '%{http_code}' -H 'Host: api.example.test' \
    "http://127.0.0.1:$port$1"
}

for attempt in {1..20}; do
  if [[ $(request "/health?token=$marker" 2>/dev/null) == 200 ]]; then
    break
  fi
  if (( attempt == 20 )); then
    echo "Nginx log probe did not become ready" >&2
    exit 1
  fi
  sleep 0.2
done
test "$(request "/integrations/zvonok/probe-valid-token?arbitrary=$marker&phone=79991234567")" = 200
test "$(request "/integrations/%7Avonok/probe-invalid-token?arbitrary=$marker&phone=79991234567")" = 404

logs=$(docker logs "$name" 2>&1)
test "$(grep -cF 'GET /health HTTP/1.1" 200' <<< "$logs")" -eq 2
for status in 200 404; do
  test "$(grep -cF "GET /integrations/zvonok/[REDACTED] HTTP/1.1\" $status" <<< "$logs")" -eq 2
done
if grep -Eq "$marker|probe-(valid|invalid)-token|79991234567" <<< "$logs"; then
  echo "Zvonok path or query data leaked to nginx logs" >&2
  exit 1
fi
