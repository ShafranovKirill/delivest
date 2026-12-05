#!/usr/bin/env bash
set -euo pipefail

project_root=${1:?Pass the directory containing delivest, delivest-bastion, and delivest-node}
: "${TEST_DB_PORT:?Set TEST_DB_PORT to a local test PostgreSQL port}"
script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
export TRANSPORT_FIXTURE_DIR
TRANSPORT_FIXTURE_DIR=$(mktemp -d)
export ERL_FLAGS="${ERL_FLAGS:-+S 4:4}"
export MIX_ENV=test TEST_DB_HOST=127.0.0.1
export MIX_TEST_PARTITION=${MIX_TEST_PARTITION:-_refactor4_transport}
mix_command=(mix)
if command -v rtk >/dev/null 2>&1; then
  mix_command=(rtk mix)
fi

bastion_job=''
agent_job=''
node_job=''
proxy_job=''
stop_peers() {
  for job in "$bastion_job" "$agent_job" "$node_job" "$proxy_job"; do
    if [[ -n "$job" ]]; then
      kill "$job" 2>/dev/null || true
    fi
  done
}
trap stop_peers EXIT
printf 'Logs in %s\n' "$TRANSPORT_FIXTURE_DIR"
for repo in delivest-bastion delivest/agent delivest-node; do
  printf '%s %s\n' "$repo" "$(git -C "$project_root/$repo" rev-parse HEAD)"
done

(
  cd -- "$project_root/delivest-bastion/bastion"
  "${mix_command[@]}" ecto.create --quiet
  "${mix_command[@]}" ecto.migrate --quiet
)
(
  cd -- "$project_root/delivest/agent"
  "${mix_command[@]}" compile
)
(
  cd -- "$project_root/delivest-node"
  "${mix_command[@]}" compile
)
fixture_port=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
(
  cd -- "$project_root/delivest-bastion/bastion"
  PHX_SERVER=true PORT="$fixture_port" exec "${mix_command[@]}" run --no-compile "$script_dir/bastion.exs"
) > "$TRANSPORT_FIXTURE_DIR/bastion.log" 2>&1 &
bastion_job=$!

for attempt in $(seq 1 200); do
  [[ -s "$TRANSPORT_FIXTURE_DIR/enrollment.json" ]] && break
  kill -0 "$bastion_job" 2>/dev/null || break
  sleep .05
done
if [[ ! -s "$TRANSPORT_FIXTURE_DIR/enrollment.json" ]]; then
  cat "$TRANSPORT_FIXTURE_DIR/bastion.log"
  exit 1
fi

python3 "$script_dir/disconnect.py" "$TRANSPORT_FIXTURE_DIR" "$fixture_port" > "$TRANSPORT_FIXTURE_DIR/proxy.log" 2>&1 &
proxy_job=$!
for attempt in $(seq 1 100); do
  [[ -s "$TRANSPORT_FIXTURE_DIR/proxy-port" ]] && break
  kill -0 "$proxy_job" 2>/dev/null || break
  sleep .05
done
test -s "$TRANSPORT_FIXTURE_DIR/proxy-port"

(
  cd -- "$project_root/delivest/agent"
  exec "${mix_command[@]}" run --no-compile "$script_dir/agent.exs"
) > "$TRANSPORT_FIXTURE_DIR/agent.log" 2>&1 &
agent_job=$!
(
  cd -- "$project_root/delivest-node"
  exec "${mix_command[@]}" run --no-compile --no-start "$script_dir/node.exs"
) > "$TRANSPORT_FIXTURE_DIR/node.log" 2>&1 &
node_job=$!

bastion_status=0
agent_status=0
node_status=0
wait "$bastion_job" || bastion_status=$?
bastion_job=''
wait "$agent_job" || agent_status=$?
agent_job=''
wait "$node_job" || node_status=$?
node_job=''
printf 'Bastion=%s Agent=%s Node=%s\nLogs in %s\n' "$bastion_status" "$agent_status" "$node_status" "$TRANSPORT_FIXTURE_DIR"
test "$bastion_status$agent_status$node_status" = 000
test -s "$TRANSPORT_FIXTURE_DIR/disconnected.json"
