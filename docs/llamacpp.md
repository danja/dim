# llama.cpp instead of Ollama

DIM's local models can come from [llama.cpp](https://github.com/ggml-org/llama.cpp)'s
`llama-server` as well as from Ollama. Ollama is the default. Each job is
switched on its own, so you can mix them:

| Job | Variable | Values |
|---|---|---|
| Embeddings: search, Related | `EMBEDDING_PROVIDER` | `ollama` (default), `llamacpp` |
| Ask tab | `ASK_PROVIDERS` | a list including `llamacpp` ([rag.md](rag.md)) |
| Bookmark summaries | `ENRICH_SUMMARISER`, or `bin/enrich.js --summariser` | `ollama` (default), `llamacpp`, `remote`, `extractive` |
| Community summaries | `COMMUNITY_SUMMARISER` | `ollama` (default), `llamacpp` |

All of them use `LLAMACPP_URL` (e.g. `http://localhost:8080`),
`LLAMACPP_API_KEY` if the server has one, and, for the chat jobs,
`LLAMACPP_MODEL` (default `qwen2.5:3b`). `OLLAMA_URL` is needed only while some
job uses Ollama. Nothing leaves the machine with either server.

## Running the server

`config/llamacpp/models.ini` lists the models. One server in router mode serves
them all and loads each when it is first asked for.

With every job on llama.cpp, set `COMPOSE_PROFILES=llamacpp` in `.env`:
`docker compose up -d` then starts llama.cpp and not Ollama (the app depends
on neither by name, only on whichever profile is on).

```sh
docker compose up -d llamacpp        # in Docker, on loopback :8080

# or a llama-server of your own (from the DIM directory)
llama-server --models-preset config/llamacpp/models.ini --models-max 2 \
  --host 127.0.0.1 --port 8080 --cors-origins localhost
```

Keep `--cors-origins localhost`: without it, any web page you visit can use the
server.

**Fetch the models first.** The first request for a model downloads it (about
270 MB for embeddings, 2 GB for chat), which takes longer than DIM waits:

```sh
curl localhost:8080/v1/embeddings -H 'Content-Type: application/json' \
  -d '{"model": "nomic-embed-text:v1.5", "input": "hello"}' | head -c 200
curl localhost:8080/v1/chat/completions -H 'Content-Type: application/json' \
  -d '{"model": "qwen2.5:3b", "max_tokens": 10, "messages": [{"role": "user", "content": "hello"}]}'
```

When the whole of DIM runs in Docker, set the variables above except
`LLAMACPP_URL` (compose sets it) and start with
`docker compose --profile llamacpp up -d`. Ollama still starts, but takes little
memory with no model loaded. `LLAMACPP_MEM` (3500m) and `LLAMACPP_MODELS_MAX`
(2) bound the container; on a 4 GB host use 1 model and a lower limit.

## Using the GPU

The default image (`:server`) is CPU-only, and Docker can't reach an NVIDIA card
without NVIDIA's toolkit, so nothing uses a GPU until you pick one of these. The
preset needs no change: a GPU build moves as many layers to the card as fit.

**In Docker (CUDA).** The image is a 2.6 GB download.

1. Install the NVIDIA Container Toolkit on the host (commands in `HUMANS.md`).
2. Add to `.env`: `COMPOSE_FILE=docker-compose.yml:docker-compose.gpu.yml`
3. `docker compose up -d llamacpp` (and `ollama`, which gets the card too).

**Without Docker (Vulkan).** A 36 MB download and nothing to install as root.
Take `llama-<build>-bin-ubuntu-vulkan-x64.tar.gz` from the
[releases](https://github.com/ggml-org/llama.cpp/releases), unpack it, and run
its `llama-server` as under "Running the server". Stop the container first
(`docker compose stop llamacpp`), since both use port 8080. Models are downloaded
again, to `~/.cache`, as the container keeps its own.

To check: `nvidia-smi` lists `llama-server` while a model is loaded, and
`llama-server --list-devices` names the card.

The embedding model stays on the CPU (`device = none` in the preset), leaving the
card to the chat model: Qwen 4 needs nearly all of it, and one search is quick
either way. For a big job (rebuilding the indexes, a first `bin/related.js`) use
the card, which was about 40 times faster on an RTX 5070 (32 texts in 0.11 s
against 4.2 s): remove that line, restart the server, run the job with
`EMBEDDING_PROVIDER=llamacpp` and no chat model loaded, then put the line back.
The vectors are the same, so the indexes work with either.

## Qwen 4 on a 12 GB card

The preset has an optional stronger chat model, `qwen4`:
[Qwen4-35B-A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B) at 2.6 bits per weight,
[quantised by Ora](https://huggingface.co/oracomputing/Qwen4-35B-A3B-Ora-GGUF).
Get the GPU working with `qwen2.5:3b` first. Then:

1. In Docker, set `LLAMACPP_MEM=8g` in `.env`, as some layers may spill over
   into main memory.
2. Restart the server so it reads the preset (`docker compose up -d llamacpp`,
   then `docker compose restart llamacpp`).
3. Start the download, 23.4 GB. It carries on if you stop `curl`:

   ```sh
   curl localhost:8080/v1/chat/completions -H 'Content-Type: application/json' \
     -d '{"model": "qwen4", "max_tokens": 10, "messages": [{"role": "user", "content": "hello"}]}'
   ```
4. Set `LLAMACPP_MODEL=qwen4` and restart DIM. Unset it to go back.

About 11.1 GB goes on the card, which is nearly all of it, so `LLAMACPP_MODEL`
serves every chat job instead of each having its own. What doesn't fit stays on the
CPU, which is slower; closing other programs that use the card helps. The other
11.5 GB is a lookup table read from disk as needed. Thinking is off, because DIM's
reply limits are too short for it.

## Switching embeddings

The indexes record only the model's name, so a different build of the same model
would be accepted and quietly make search worse. With both servers up, check:

```sh
node bin/embedding-compare.js
```

If the vectors match, set `EMBEDDING_PROVIDER=llamacpp` and restart DIM. If not,
both indexes need rebuilding, which takes hours on a CPU. The preset uses the F16
build because that is what Ollama serves; a smaller quantisation gives different
vectors.

`llama-server` refuses a text longer than `ubatch-size` (2048 tokens in the
preset) where Ollama cuts it. DIM cuts such a text itself and tries again.

## Other models

Add a section to `models.ini` and name it in `LLAMACPP_MODEL`. Give a name with a
colon as an `alias`, as the existing sections do: in a section name, what
follows the colon is read as a quantisation and rewritten.

A `llama-server` started with a single model (`-m file.gguf`) also works. For
embeddings start it with `--embeddings --ubatch-size 2048 --alias
nomic-embed-text:v1.5`, since DIM checks that the model is there by name.

## Freeing the GPU for a while

`bin/qwen.sh stop` unloads `qwen4` (about 11 GB of GPU memory back in two
seconds); `bin/qwen.sh start` loads it again (about ten seconds);
`bin/qwen.sh status` shows what's loaded and the GPU memory. Give another
model's name to act on that one (`bin/qwen.sh stop qwen`). The server keeps
running, and the embedding model stays loaded. The router loads a model when
something asks for it, so while it's stopped, a question to Ask (yours or the
public one) loads it again: check with `status`.

Bookmark summaries don't: before each one, the enricher asks the server's
model list whether `LLAMACPP_MODEL` is loaded, and if it isn't (or the server
can't be reached) it uses the offline summary at once. Without that check each
saved bookmark made the router load `qwen4` back, waiting up to two minutes
and a retry if the GPU was busy. The answer is kept for 15 seconds
(`ENRICH_CONFIG.llamacppReadyCacheMs`). A bookmark summarised offline that
way keeps that summary unless enriched again with `--force`.

## From another machine (peasant, say)

The server listens on loopback only. To use it from another machine on the
same network:

1. In `.env`: add `docker-compose.lan.yml` to `COMPOSE_FILE`, set
   `LLAMACPP_LAN_ADDR` to this machine's LAN address (192.168.0.10, its fixed
   Wi-Fi address; the wired 192.168.0.105 comes from DHCP and can change), and set
   `LLAMACPP_API_KEY` (`openssl rand -hex 24`). With a key, the server
   refuses requests without it; DIM, its tools and `bin/qwen.sh` send it.
2. `sudo docker compose up -d llamacpp app` (both, so both get the key).
3. If a firewall is on (`sudo ufw status`), allow the network in:
   `sudo ufw allow from 192.168.0.0/24 to any port 8080 proto tcp`.

On the other machine, for [peasant](https://github.com/danja/peasant), in
`~/.config/peasant/.env`:

```sh
PEASANT_PROVIDERS=llamacpp            # first, or alone
LLAMACPP_BASE_URL=http://127.0.0.1:8080/v1      # through an SSH tunnel: see below
LLAMACPP_API_KEY=<the key from this machine's .env>
LLAMACPP_MODEL=qwen4
LLAMA_ARG_CTX_SIZE=262144             # qwen4's ctx-size in models.ini
LLAMACPP_THINKING=on                  # think first (peasant's llamacpp-thinking branch)
```

peasant won't send a key over plain http except to loopback, so on the
other machine forward a port over SSH first (encrypted, key included):
`ssh -f -N -L 8080:127.0.0.1:8080 danny@192.168.0.10`. That reaches the
server from this machine's side, so it doesn't need steps 1 and 3 at all,
only the key. Check: `curl -H "Authorization: Bearer <key>" http://127.0.0.1:8080/v1/models`.

qwen4's context is 262,144 tokens (256k) with an 8-bit cache, about 2.5 GB:
it was trained for 1M, but only 10 of its 40 layers keep a per-token cache
(about 10 KB a token at q8_0), so 1M would need 10 GB, more than the card has
beside the weights. Every GB of cache moves that much of the weights off the
card, so a bigger context means slower writing (97 tokens/s at 8k, measured;
`bin/qwen.sh status` shows the context in force). `parallel = 1`, so peasant
and DIM's Ask (including the public one) take turns. Thinking stays off for
DIM; peasant turns it on per request.
`bin/qwen.sh stop` unloads it for everyone; a request from either loads it again.
