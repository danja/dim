# Run Muse Glimmer 1.5 30B on an RTX 5070 with Basalt

Start with **STQ 2.50 bpw / 3.00 bpw attention** for text and coding. The community pack is quantized from Meta's base BF16 weights. Its download is **12.39 GiB**, but the text weights occupy **9.00 GiB**. The file also bundles a vision tower and DFlash 2 drafter. Starting with text and speculation disabled leaves room for the KV cache and runtime allocations. Basalt's standard Glimmer NVFP4 pack is 17.98 GiB on disk, and the 3.50 bpw STQ tier already uses 11.93 GiB for text weights alone. [STQ files and sizing](https://huggingface.co/florian862-art/Muse-Glimmer-1.5-30B-STQ-Basalt) · [Basalt Glimmer documentation](https://github.com/jesdga95/basalt/blob/main/docs/models/museglimmer.md)

## Installation on this host

The Glimmer-only build is at `/home/danny/github/dim/.cache/basalt/bin/basalt`.
The `basalt-glimmer.service` user service uses the verified model in
`.cache/glimmer` and starts Basalt on `127.0.0.1:8081` under the alias
`glimmer`. The service uses a 65,536-token context, INT8 KV cache and
a 650 MiB VRAM reserve. The default 1,024 MiB reserve prevented 64K from
loading on this host. The installation uses a workspace-local CUDA toolkit
and Python environment.

```bash
journalctl --user -u basalt-glimmer.service -f
curl -fsS http://127.0.0.1:8081/health
```

With the service running, go straight to the API smoke test in step 4 or
the client tests in step 6.

### Start and stop the services

Two user services are installed in `~/.config/systemd/user/` and start when you log in:

| Service | What it does |
|---|---|
| `basalt-glimmer` | Serves Glimmer on `127.0.0.1:8081` |
| `dim-basalt-bridge` | Lets DIM in Docker reach it, on `172.17.0.1:8081` |

Both restart after a crash.

```bash
systemctl --user status basalt-glimmer dim-basalt-bridge
systemctl --user start basalt-glimmer dim-basalt-bridge
systemctl --user stop basalt-glimmer
```

The model takes a few seconds to load. It is ready when `curl -fsS http://127.0.0.1:8081/v1/models` lists `glimmer`.

- **GPU memory.** Glimmer uses about 9 GB of the 12 GB. Stop it before loading another large model, such as one in llama.cpp.
- **After logging out.** User services stop once you have fully logged out. To run them from boot, use `sudo loginctl enable-linger $USER`.
- **After a Node upgrade.** `dim-basalt-bridge.service` names the full path of Node. If that version is removed, correct `ExecStart`, then run `systemctl --user daemon-reload` and start it again.
- **After editing a service file.** Run `systemctl --user daemon-reload`, then `systemctl --user restart` with the service's name.

If Peasant or the Ask tab gets no answer from Glimmer, check these services first. llama.cpp is a separate server on port 8080, though Peasant's provider for Glimmer is also named `llamacpp`.

## 1. Get the NVIDIA driver working

These instructions target this Linux Mint 22.3 host, based on Ubuntu 24.04. The [saved GPU report](../nvidia-smi.md) shows the RTX 5070 at index 0 with driver 620.85.02 and CUDA UMD 13.5. A live query outside the sandbox confirmed the same driver and 11,408 MiB free out of 12,227 MiB. That leaves about 2.1 GiB beyond the 9.00 GiB text weights for the KV cache and runtime allocations at the time of the check. Basalt, DIM Ask, and Peasant passed a live inference smoke test. [NVIDIA GPU table](https://developer.nvidia.com/cuda/gpus) · [Basalt requirements](https://github.com/jesdga95/basalt#requirements)

```bash
nvidia-smi --query-gpu=index,name,driver_version,memory.total,memory.free --format=csv
```

Run this in a regular host terminal. The same query failed inside the restricted workspace sandbox. If it fails in the host terminal, inspect the current boot log and check Mint's **Driver Manager** for a compatible NVIDIA driver from branch R580 or newer. [Linux Mint driver setup](https://linuxmint-installation-guide.readthedocs.io/en/latest/drivers.html)

```bash
sudo journalctl -k -b --no-pager | rg -i 'nvidia|NVRM'
```

## 2. Install build prerequisites and build Basalt

Install the CUDA 13 toolkit with cuBLAS using NVIDIA's Ubuntu 24.04 x86-64 package instructions and a driver compatible with the selected toolkit. Have CMake 3.30 or newer, GCC/G++ 13 or newer, Ninja, Git, curl, jq, and uv available on your PATH. Check the actual toolkit with `nvcc --version`; the CUDA line in `nvidia-smi` reports driver capability. Allow roughly 20 GiB of free disk space for the first pack, build, and dependencies. [NVIDIA CUDA installation guide](https://docs.nvidia.com/cuda/cuda-installation-guide-linux/) · [Basalt build guide](https://github.com/jesdga95/basalt/blob/main/docs/building.md) · [uv installation](https://docs.astral.sh/uv/getting-started/installation/)

Use the upstream merge commit that added dense STQ support. Basalt v0.10.0 predates this merge. For a future prebuilt release, check the release notes for Glimmer dense STQ support before using its Linux x64 archive. [STQ merge](https://github.com/jesdga95/basalt/pull/3637) · [Basalt releases](https://github.com/jesdga95/basalt/releases)

```bash
nvcc --version
cmake --version
g++ --version
ninja --version
uv --version

mkdir -p ~/src
git clone https://github.com/jesdga95/basalt.git ~/src/basalt
cd ~/src/basalt
git checkout --detach 386cf02
cmake --workflow --preset release
bin/basalt doctor
```

Resolve any GPU, cuBLAS, or Python errors reported by `doctor` before continuing.

## 3. Download the Hugging Face pack

The downloader keeps a partial file in DIM's ignored `.cache/glimmer` directory and resumes it on rerun. It checks the byte count and published SHA-256 before naming the finished file `.basalt`. [Hugging Face model card and checksums](https://huggingface.co/florian862-art/Muse-Glimmer-1.5-30B-STQ-Basalt)

Run in a regular host terminal. For a foreground download, run `/home/danny/github/dim/bin/download-glimmer`. To start or resume it in the background under your current login, use the user service below. If the service is already running, check its journal instead.

```bash
systemd-run --user --unit=glimmer-download /home/danny/github/dim/bin/download-glimmer
journalctl --user -u glimmer-download.service -f
```

Look for `Ready` in the journal before starting Basalt. Ctrl+C exits the journal view while the service continues downloading.

## 4. Start with an 8K text context

Use the RTX 5070's index from step 1 if it differs from `0`. INT8 keeps KV memory down, and `--spec 0` skips loading the DFlash 2 drafter. Start small to measure headroom on this machine. [Basalt Glimmer STQ options](https://github.com/jesdga95/basalt/blob/main/docs/models/museglimmer.md)

```bash
bin/basalt serve /home/danny/github/dim/.cache/glimmer/Muse-Glimmer-1.5-30B-STQ-2.50bpw-Attn3.00.basalt \
  --gpu 0 --kv int8 --max-context 8192 --spec 0 --alias glimmer --host 127.0.0.1 --port 8081
```

Wait for the server to report that the model has loaded. In a second terminal, check health, discover the served model ID, and make a short request. [Basalt API quick start](https://github.com/jesdga95/basalt#quick-start)

```bash
glimmer_url=http://127.0.0.1:8081
curl -fsS "$glimmer_url/health" | jq .
glimmer_id=$(curl -fsS "$glimmer_url/v1/models" | jq -er '.data[0].id')

jq -n --arg model "$glimmer_id" '{
  model: $model,
  messages: [{role: "user", content: "Reply with the word ready."}],
  max_tokens: 32,
  reasoning_effort: "none"
}' | curl -fsS "$glimmer_url/v1/chat/completions" \
  -H 'Content-Type: application/json' --data-binary @- | jq .

nvidia-smi --query-gpu=index,name,memory.used,memory.free --format=csv
```

## 5. Tune for your workload

- **Longer text sessions.** Stop Basalt with Ctrl+C and restart with `--max-context 32768`. Try `65536` or `131072` if larger prompts need it and the preceding setting leaves headroom. The pack targets 128K text context on 12 GB. Confirm available VRAM while processing a representative long prompt. If startup runs out of memory, close other GPU apps or restart at `4096`. [Basalt Glimmer memory estimates](https://github.com/jesdga95/basalt/blob/main/docs/models/museglimmer.md)
- **Images or faster speculative decoding.** Try the smaller 2.00 bpw / 2.50 bpw attention pack if those features matter more than text fidelity. It downloads at 10.93 GiB and uses 7.54 GiB for text weights. Dynamic vision stages the encoder in system RAM and needs temporary GPU memory during image processing. Test an actual image at 8K before increasing context. If memory is tight, try `--spec 0` to skip the drafter. [Hugging Face tier comparison](https://huggingface.co/florian862-art/Muse-Glimmer-1.5-30B-STQ-Basalt)

```bash
uv tool run --from huggingface-hub hf download \
  florian862-art/Muse-Glimmer-1.5-30B-STQ-Basalt \
  Muse-Glimmer-1.5-30B-STQ-2.00bpw-Attn2.50.basalt --local-dir models

bin/basalt serve models/Muse-Glimmer-1.5-30B-STQ-2.00bpw-Attn2.50.basalt \
  --gpu 0 --kv int8 --max-context 8192 --spec 16 --vision dynamic --vram-reserve-mib 300
```

## 6. Use the same Basalt server from DIM and Peasant

Leave Basalt running on the host. Both applications already have a local OpenAI-compatible chat provider named `llamacpp`. Both can point that provider at Basalt and use the exact model ID returned by `/v1/models`. Run these smoke tests from a host terminal. Use the Basalt port in `glimmer_url` throughout. The installed service uses 8081 so a separate llama.cpp server can keep port 8080.

```bash
glimmer_url=http://127.0.0.1:8081
glimmer_id=$(curl -fsS "$glimmer_url/v1/models" | jq -er '.data[0].id')
```

**DIM Ask.** From the DIM repository, test the same provider and answer functions the Ask tab uses. Keep the existing embedding provider for retrieval.

```bash
cd ~/github/dim
ASK_PROVIDERS=llamacpp LLAMACPP_URL="$glimmer_url" \
  LLAMACPP_MODEL="$glimmer_id" LLAMACPP_API_KEY= \
  node --input-type=module <<'JS'
import { answer } from './src/ask/answer.js'
import { askProviders } from './src/ask/providers.js'

const result = await answer({
  providers: askProviders(),
  question: 'Reply with the word ready.',
  mode: 'general'
})
console.log(result)
if (result.error) process.exitCode = 1
JS
```

For the Ask tab, set the same values in the environment of the DIM process and restart it. For DIM in Docker, use a Basalt endpoint reachable from the container. Container loopback addresses resolve inside the container.

**Peasant.** Use its existing local provider and set the context budget to match the server. An empty `LLAMACPP_THINKING` leaves Basalt's native thinking settings in effect.

```bash
cd ~/github/peasant
PEASANT_PROVIDERS=llamacpp LLAMACPP_BASE_URL="$glimmer_url/v1" \
  LLAMACPP_MODEL="$glimmer_id" LLAMACPP_API_KEY= LLAMACPP_THINKING= \
  LLAMA_ARG_CTX_SIZE=65536 PEASANT_MAX_OUTPUT_TOKENS=512 \
  node bin/peasant.js ask "Reply with the word ready."
```

Once that succeeds, use the same settings with `peasant run` for tool-enabled sessions. Match `LLAMA_ARG_CTX_SIZE` to any later change to Basalt's `--max-context`. After testing, put the values into Peasant's normal configuration if you want to make Glimmer its default.

### Use Glimmer in DIM's Docker deployment

On this host, `ASK_PROVIDERS=basalt` selects Glimmer for chat and
`EMBEDDING_PROVIDER=llamacpp` keeps retrieval embeddings on llama.cpp.
DIM's container reaches the host through the authenticated
`dim-basalt-bridge.service` on Docker's `172.17.0.1` interface. The bridge
only forwards chat completion requests to Basalt on loopback. Its token
comes from `BASALT_API_KEY` in the local `.env`.

```bash
cd ~/github/dim
sudo docker compose up -d --build --no-deps app
```

This rebuilds and recreates the DIM app container while its existing llama.cpp
and Fuseki containers continue running. In Ask, a Glimmer reply is labelled
`basalt/glimmer`. Check the bridge journal with
`journalctl --user -u dim-basalt-bridge.service -f`.
