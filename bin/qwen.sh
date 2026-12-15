#!/usr/bin/env bash
# Take a chat model off the GPU for a while, and put it back.
#
#   bin/qwen.sh stop      unload qwen4: frees its GPU memory
#   bin/qwen.sh start     load it again (takes a few seconds)
#   bin/qwen.sh status    what's loaded, and GPU memory
#
#   bin/qwen.sh stop qwen   another model from config/llamacpp/models.ini
#
# llama.cpp runs in router mode (docs/llamacpp.md), so this unloads one model
# without restarting the server; the embedding model stays. Note: the router
# loads a model when something asks for it, so while it's stopped a question to
# Ask (yours or the public one) loads it again. `status` shows if that happened.
# LLAMACPP_URL (from .env, else http://localhost:8080) says where the server is,
# and LLAMACPP_API_KEY (from .env) is its key, if it has one.
set -euo pipefail

action=${1:-status}
model=${2:-qwen4}
here=$(cd "$(dirname "$0")/.." && pwd)
url=${LLAMACPP_URL:-$(grep -s '^LLAMACPP_URL=' "$here/.env" | cut -d= -f2- || true)}
url=${url:-http://localhost:8080}
url=${url%/}
url=${url%/v1}
# The server's key (LLAMACPP_API_KEY), if it has one, in a curl config on stdin, not on the command line.
key=${LLAMACPP_API_KEY:-$(grep -s '^LLAMACPP_API_KEY=' "$here/.env" | cut -d= -f2- || true)}
api () { printf 'header = "Authorization: Bearer %s"\n' "$key" | curl -K - "$@"; }

state () {
  api -sf -m 10 "$url/models" | python3 -c '
import json, sys
want = sys.argv[1]
for m in json.load(sys.stdin)["data"]:
    if m["id"] == want: print(m["status"]["value"]); break
else: print("unknown")' "$1"
}

gpu () {
  if command -v nvidia-smi > /dev/null; then
    nvidia-smi --query-gpu=memory.used,memory.total --format=csv,noheader,nounits |
      awk -F', ' '{ printf "GPU memory: %.1f of %.1f GB in use\n", $1 / 1024, $2 / 1024 }'
  fi
}

if ! api -sf -m 5 "$url/models" > /dev/null; then
  echo "llama.cpp isn't answering at $url (docker compose up -d llamacpp?)" >&2
  exit 1
fi
if [ "$(state "$model")" = unknown ] && [ "$action" != status ]; then
  echo "No model called $model; these are configured:" >&2
  api -sf "$url/models" | python3 -c 'import json, sys; [print("  " + m["id"]) for m in json.load(sys.stdin)["data"]]' >&2
  exit 1
fi

# Wait (up to two minutes) for the model to reach a state.
wait_for () {
  for _ in $(seq 1 120); do
    [ "$(state "$model")" = "$1" ] && return 0
    sleep 1
  done
  echo "$model is still $(state "$model") after two minutes" >&2
  return 1
}

case "$action" in
  stop)
    if [ "$(state "$model")" = unloaded ]; then echo "$model isn't loaded."; gpu; exit 0; fi
    api -sf -m 30 -X POST "$url/models/unload" -H 'Content-Type: application/json' -d "{\"model\": \"$model\"}" > /dev/null
    wait_for unloaded
    echo "$model unloaded. A question to Ask will load it again; bin/qwen.sh start when you're done."
    gpu
    ;;
  start)
    if [ "$(state "$model")" = loaded ]; then echo "$model is already loaded."; gpu; exit 0; fi
    api -sf -m 30 -X POST "$url/models/load" -H 'Content-Type: application/json' -d "{\"model\": \"$model\"}" > /dev/null
    echo "Loading $model…"
    wait_for loaded
    echo "$model loaded."
    gpu
    ;;
  status)
    api -sf "$url/models" | python3 -c '
import json, sys
for m in json.load(sys.stdin)["data"]:
    ctx = (m.get("meta") or {}).get("n_ctx")
    print("  " + m["id"] + ": " + m["status"]["value"] + (f" (context {ctx:,} tokens)" if ctx and m["status"]["value"] == "loaded" else ""))'
    gpu
    ;;
  *)
    echo "usage: bin/qwen.sh stop|start|status [model]" >&2
    exit 2
    ;;
esac
