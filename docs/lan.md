# Use Glimmer from Peasant on another LAN machine

Basalt runs on `office` as `basalt-glimmer.service`. It serves model
`glimmer` on port 8081 with a 65,536-token context. An SSH tunnel gives
Peasant a loopback URL on the client machine. See the [Glimmer setup guide](glimmer.md)
for installing or restarting Basalt.

## 1. Open the tunnel on the Peasant machine

```bash
ssh -N -o ExitOnForwardFailure=yes \
  -L 127.0.0.1:18081:127.0.0.1:8081 danny@192.168.0.10
```

If `office` doesn't resolve, substitute its LAN IP address. Leave this
terminal open while using Peasant. Press Ctrl+C there when you want to close
the tunnel.

## 2. Configure Peasant on the client

Add or update these settings in `~/.config/peasant/.env`.

```dotenv
PEASANT_PROVIDERS=llamacpp
LLAMACPP_BASE_URL=http://127.0.0.1:18081/v1
LLAMACPP_MODEL=glimmer
LLAMACPP_API_KEY=
LLAMACPP_THINKING=
LLAMA_ARG_CTX_SIZE=65536
PEASANT_MAX_OUTPUT_TOKENS=512
```

Match `LLAMA_ARG_CTX_SIZE` to Basalt's context limit if it changes. Raise
`PEASANT_MAX_OUTPUT_TOKENS` for tasks that need longer replies.

## 3. Verify the connection

Open a second terminal on the Peasant machine and run:

```bash
curl -fsS http://127.0.0.1:18081/health
peasant ask "Reply with the word ready."
```

The health response should show `"loaded": true` and model `glimmer`.
Peasant should reply `ready`. If a project's `.env` overrides the provider
settings, run the smoke test from your home directory first. If the health
check fails, check that the SSH tunnel is open and that Basalt is running on
`office`.
