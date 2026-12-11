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
follows the colon is read as a quantisation and rewritten. For a GPU, add
`n-gpu-layers = 99` and use a GPU build (image tag `server-cuda`, `server-vulkan`, …).

A `llama-server` started with a single model (`-m file.gguf`) also works. For
embeddings start it with `--embeddings --ubatch-size 2048 --alias
nomic-embed-text:v1.5`, since DIM checks that the model is there by name.
