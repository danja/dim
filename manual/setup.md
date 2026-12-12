---
layout: page
title: Setting it up
---

You need Node 20.11 or later and Docker with Compose v2. Docker runs the store (Fuseki) and the embedding model. If you already have a SPARQL 1.1 store and Ollama you can point DIM at those instead.

```sh
git clone https://github.com/danja/dim.git && cd dim
npm install
cp .env.example .env        # fill it in: there are no defaults
docker compose up -d --wait fuseki ollama
docker compose exec ollama ollama pull nomic-embed-text:v1.5   # once
npm test
node bin/serve.js           # http://localhost:4110
```

`.env` is where the passwords and the write token go. There are deliberately no defaults: if something is missing DIM says so and stops, rather than guessing. `DIM_WRITE_TOKEN` (16 characters or more) is what you log in with. Without it everything is read only.

Fuseki and Ollama only listen on loopback. A fresh store is empty, so either import something (see [Tools](tools.html)) or just start saving things in the browser.

If you'd rather use llama.cpp than Ollama, there's a page on that: [`docs/llamacpp.md`](https://github.com/danja/dim/blob/main/docs/llamacpp.md).

## Running it for real

There are two ways to keep it running. Pick one, they both want port 4110.

A systemd service, `deploy/dim.service`, starts the store and then the app at boot. Check the user, folder and `node` path in it first.

```sh
sudo cp deploy/dim.service /etc/systemd/system/dim.service
sudo systemctl daemon-reload
sudo systemctl enable --now dim
```

Or everything in Docker:

```sh
docker compose up -d --build app    # again after every git pull
```

In Docker the app keeps its data in the `app-data` volume, not `./data`.

One thing that catches me out: the server keeps a lot in memory. After a command-line tool writes to the store, restart the server to see the change.

More on all this, including memory use and running it on a server, in [`docs/deployment.md`](https://github.com/danja/dim/blob/main/docs/deployment.md).
