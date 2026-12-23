# HUMANS.md

Things Claude can't or shouldn't do for you. Claude: add a section here when a
task needs a manual step from Danny, and say so in the reply.

## Install axe-core (accessibility checks)


```sh
npm install --save-dev axe-core playwright
npx playwright install chromium
```

DONE.

## Install the boot service (systemd)

`deploy/dim.service` starts DIM when the computer boots. It needs root, so run
it yourself (from the repo root, after checking the paths in the file):

```sh
sudo cp deploy/dim.service /etc/systemd/system/dim.service
sudo systemctl daemon-reload
sudo systemctl enable --now dim
systemctl status dim
```

DONE - but error reported.

Stop anything already on :4110 first (a `node bin/serve.js` in a terminal, or
the `dim-app` container).

## Nightly backups (systemd timer)

No backup has been made on this machine yet. DIM runs in Docker here, so
use the Docker unit: it runs `bin/backup-nightly.sh` every night with
`DIM_DOCKER=1`, each step in a throwaway app container, so the indexes in
the app-data volume are included (docs/backup.md, "Every night,
automatically"). It runs as root, so install it yourself:

```sh
sudo chown 1001:1001 backups        # the container's user writes the backups
sudo cp deploy/dim-backup-docker.service /etc/systemd/system/dim-backup.service
sudo cp deploy/dim-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now dim-backup.timer
sudo systemctl start dim-backup && journalctl -u dim-backup -n 30
```

Then, for a copy off the machine: set up restic (docs/backup.md, "Off this
machine") and put `RESTIC_REPOSITORY` and `RESTIC_PASSWORD_FILE` in
`~/.config/dim/backup.env`. Until then the nightly log says the copy was
skipped.

## Projects from your clones (once DIM runs again)

When the store is up, scan your clones and turn the ones you care about
into projects (docs/commands-farelo.md, "Projects"):

```sh
node bin/clones.js --root ~/github
```

Then open http://localhost:4110/farelo/projects: **Make a project** on each
clone you want to track, and give each a status and goal through
**Review**. Add real-world projects with **New project**. Rerun the scan
whenever you like (a server timer is planned).

## The blog in DIM's store (danny.ayers.name)

DIM's Fuseki now has a second dataset, `danny.ayers.name`, for the blog
(`config/fuseki/assembler-blog.ttl`). The blog repo reads its login from
its own `.env` (made for you, not in git; see its `.env.example`) instead of
`postcraft/system/endpoints.json`, which now points at port 3031. Once
Docker works for you:

```sh
cd ~/github/dim && docker compose up -d fuseki   # recreates it with the new dataset
curl -s -u admin:"$(grep ^SPARQL_PASSWORD= .env | cut -d= -f2)" http://localhost:3031/\$/datasets | grep -o '"ds.name" *: *"[^"]*"'
# → "/dim" and "/danny.ayers.name"

cd ~/github/danny.ayers.name
mv postcraft/.md-to-sparqlstore-cache.json /tmp/   # else it skips every post as "unchanged"
./build.sh
```

Then restart DIM (or wait 10 minutes): http://localhost:4110/archive/ lists
the posts, and search, Related (`node bin/related.js`) and the day view
include them. The transmissions change that makes the `.env` login work
(`${NAME}` in endpoints.json) is in `~/github/transmissions`, not yet
committed there.

The old password in endpoints.json is still in that public repo's history.
It only guarded a Fuseki on localhost, but if you used it anywhere else,
change it there.

## Check and judge (Claude can't do these)

Open items from `TODO.md` that need your eyes, your data or your decision:

1. **Restart the server** so the new Wiki landing page shows (`/wiki/`), then
   look at it at 375px in light and dark. Tell Claude if the cards or the
   folded "All pages" list look wrong; the axe run waits on the install above.
2. **Try the Graph RAG options on live data.** Run `node bin/communities.js`,
   then `node bin/ask.js --similar --communities "…"` on a few real questions,
   and settle the defaults in `RAG_CONFIG` (`config/preferences.js`).
3. **Judge `bin/ask.js` on 10–20 real questions** and note which settings
   (`hops`, `fanout`, link weights) give better sources; tell Claude what to
   tune.
4. **Try `node bin/communities.js --similar`** (slow the first time: one
   embedding per item in the links graph; it needs Ollama) and compare
   `--list` with and without it. Keep it only if the clusters read better.
5. **Try Move to a task** on a throwaway wiki page and outline item (the
   button asks first; the note is deleted, a page with its history). Check the
   new buttons at 375px. Say if task → note should move too, rather than
   only link as the Make buttons do.
6. **Commit** the work so far (Claude doesn't commit unless asked).
7. **If you want llama.cpp for embeddings**, run `node bin/embedding-compare.js`
   with both servers up before setting `EMBEDDING_PROVIDER=llamacpp`
   (`docs/llamacpp.md`). Nothing changes until you set it.

## NVIDIA GPU in Docker

Lets the llama.cpp and Ollama containers use the graphics card
(`docs/llamacpp.md`, "Using the GPU"; there is also a route without Docker).
Restarting Docker restarts every container, so let any model download finish first.

```sh
curl -fsSL https://nvidia.github.io/libnvidia-container/gpgkey | \
  sudo gpg --dearmor -o /usr/share/keyrings/nvidia-container-toolkit-keyring.gpg
curl -sL https://nvidia.github.io/libnvidia-container/stable/deb/nvidia-container-toolkit.list | \
  sed 's#deb https://#deb [signed-by=/usr/share/keyrings/nvidia-container-toolkit-keyring.gpg] https://#g' | \
  sudo tee /etc/apt/sources.list.d/nvidia-container-toolkit.list
sudo apt-get update && sudo apt-get install -y nvidia-container-toolkit
sudo nvidia-ctk runtime configure --runtime=docker
sudo systemctl restart docker
```

Then add `COMPOSE_FILE=docker-compose.yml:docker-compose.gpu.yml` to `.env` and run
`docker compose up -d llamacpp`. `nvidia-smi` should list `llama-server` once a
model is loaded.

## The manual on GitHub Pages

`manual/` is published by `.github/workflows/pages.yml` when it changes on main.
Once: GitHub → danja/dim → Settings → Pages → Source: **GitHub Actions**
(or `gh api -X POST repos/danja/dim/pages -f build_type=workflow`). Then push,
or run the **Manual** workflow by hand. It appears at https://danja.github.io/dim/.

## Twitter archive for bookmarks (TODO.md, ELFQuake)

X → Settings → Your account → Download an archive of your data. It takes a day or
so to arrive. Put the zip somewhere under ~/ (not in the repo) and say where it is.

## llama.cpp for peasant on another machine (2026-12-15)

llama.cpp needs `LLAMACPP_API_KEY` (in `.env`; DIM sends it). peasant on
monokith reaches it through an SSH tunnel, so no LAN port is open
(`docker-compose.lan.yml` is out of `COMPOSE_FILE`). On monokith:

```sh
ssh -f -N -L 8080:127.0.0.1:8080 danny@192.168.0.10
```

and in `~/.config/peasant/.env` there: `PEASANT_PROVIDERS=llamacpp`,
`LLAMACPP_BASE_URL=http://127.0.0.1:8080/v1`, `LLAMACPP_API_KEY=<key>`,
`LLAMACPP_MODEL=qwen4`, `LLAMA_ARG_CTX_SIZE=262144`, and `LLAMACPP_THINKING=on`
for thinking (peasant's `llamacpp-thinking` branch).

To apply qwen4's 256k context and close the LAN port (2026-12-15):

```sh
sudo docker compose up -d --build app                 # DIM's latest code (calendar in Ask)
sudo docker compose up -d --force-recreate llamacpp   # reads models.ini again; loopback only
bin/qwen.sh status                                    # qwen4: loaded (context 262,144 tokens)
```

### The lasting tunnel from monokith (2026-12-15)

monokith has a key for this alone (`~/.ssh/llm_tunnel`) and a user service,
`llm-tunnel`, that keeps `ssh -L 8080:127.0.0.1:8080 danny@192.168.0.10` up;
peasant there points at `http://127.0.0.1:8080/v1` (its `.env`, backed up as
`.env.bak-2026-12-15`). Left for you: authorise the key on this machine, for
that one port and nothing else (no shell, no other forwarding):

```sh
echo 'restrict,port-forwarding,permitopen="127.0.0.1:8080",command="/bin/false" ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIFLjW79o2Xti9/tHKTymV5FKZJfhS20UtCx/FeF9zAX6 monokith llm tunnel' >> ~/.ssh/authorized_keys
```

then on monokith:

```sh
systemctl --user enable --now llm-tunnel
loginctl enable-linger danny     # so it runs without being logged in (may need sudo)
```

### DIM over MCP for peasant on monokith (2026-12-15)

`.env` now has a `peasant` editor account (`DIM_TOKEN_PEASANT`); monokith's
peasant has it in `~/.config/peasant/mcp.json`, and `llm-tunnel` also
forwards 4110. Left for you:

1. In `~/.ssh/authorized_keys` here, on the "monokith llm tunnel" line, change
   `permitopen="127.0.0.1:8080"` to
   `permitopen="127.0.0.1:8080",permitopen="127.0.0.1:4110"` (the line is in
   twice: change both, or delete one).
2. `sudo docker compose up -d --build app` so the live DIM knows the account.


## Rebuild for the MCP changes (2026-12-22)

One rebuild covers the new task and note tools, the shorter descriptions and the
per-account instructions:

```sh
docker compose up -d --build app
```

Agents that are already connected see the new tools after they reconnect.

To let peasant use them, change `peasant:reader` to `peasant:editor` in
`DIM_ACCOUNTS`, in `.env`, before the rebuild, and add the tools to the `tools`
list in `~/.config/peasant/mcp.json`.

## Rebuild for goals in "What next?" (2026-12-23)

```sh
docker compose up -d --build app
```

Then `/farelo/next` ranks by the Goals outline (`docs/goals.md`).

## Scan the clones on a timer (2026-12-23)

So the projects pages keep up with `~/github`. A user unit, no root:

```sh
mkdir -p ~/.config/systemd/user
cp deploy/dim-clones.service deploy/dim-clones.timer ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now dim-clones.timer
systemctl --user start dim-clones && journalctl --user -u dim-clones -n 5
```
