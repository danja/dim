# Graph RAG

`GET /context.json?q=…`, the MCP tool `dim_context` and `bin/ask.js "…"` gather
what DIM holds on a question: hybrid search seeds, spread along links and
topics, ranked, with each item's text (`passage(iri)` facet hook) within a
character budget. DIM generates no answer; the caller cites the `href`s.

Defaults live in `RAG_CONFIG` (`config/preferences.js`). Every setting can be
tried per request, and the response echoes the `settings` used:

    node bin/ask.js --hops 1 --fanout 6 --similar --communities "modular synths"
    /context.json?q=modular+synths&hops=1&similar=1&communities=1
    dim_context { q, options: { hops: 1, similar: true } }

| Name | Setting | Default |
|---|---|---|
| `seeds` `hops` `hopDecay` `fanout` `limit` | search hits to start from; hops; score kept per extra hop; links followed per node; items returned | 8, 2, 0.5, 12, 15 |
| `charBudget` `passageChars` | total and per-item text | 12000, 1500 |
| `wPartOf` `wResource` `wRelated` `wMentions` | link kind weights | 0.9, 0.9, 0.8, 0.5 |
| `topicWeight` `topicMembers` | shared-topic expansion; topics bigger than this are skipped | 0.4, 30 |
| `hashtags` `tagWeight` `tagMembers` | on/off; expansion to the other resources carrying the same `#tag` (see `docs/hashtags.md`); tags more than this many use are skipped | on, 0.5, 30 |
| `similar` `similarK` `similarMin` `similarWeight` `similarNodes` | **option**: also spread to the nearest embedding neighbours of the best `similarNodes` nodes per hop (each costs one embedding, about a second on a CPU, cached after; helps when links are sparse) | off, 4, 0.6, 0.7, 5 |
| `communities` `communityK` `communityMin` `communityBoost` | **option**: add the clusters whose summaries match the question and boost their best-connected members | off, 2, 0.5, 0.5 |

## Communities

`node bin/communities.js` clusters the links graph (plus each small topic as a
hub) by label propagation with edges weighted by shared neighbours, asks a
local LLM (`RAG_CONFIG.communities.summaryModel`; Ollama, or llama.cpp with
`COMMUNITY_SUMMARISER=llamacpp`) for a summary
of each cluster, embeds it and writes `data/communities.json` (derived;
included in backups). A cluster with unchanged members keeps its summary, so
reruns only pay for what changed; with no LLM a list of titles stands in
(marked in `--list`). The server picks up a rebuild without a restart.

Clusters only reflect explicit links and topics, so they are as good as the
graph is dense. `node bin/communities.js --similar` also joins each item of
that graph to its nearest embedding neighbours (`RAG_CONFIG.similarity`:
`k`, `minScore`, weight `weight` × score), so clusters can form where links
are sparse, and neighbours outside the links graph are pulled in. It costs one
embedding per item (about a second each on a CPU; cached after), so expect a
long first run; summaries of unchanged clusters are still reused.

## The Ask tab

`/ask` is a chat over all of this: each question runs the retrieval, then a
model answers from the numbered sources and cites them as `[1]`, linking to
the source below the answer. Under each answer, **sources** lists what was
retrieved with its score, how it was reached (search hit, hops, the link kinds
`via`) and the cluster summaries used, so it doubles as the place to try
settings: the **Settings** box has the three switches (similar items, cluster
summaries, retrieval only) and a free-text field taking the option names above
(`hops=1 fanout=6 wRelated=1`). The last four exchanges are sent as context.
The owner only (it spends model time); without JavaScript the form posts and
shows the one turn. `POST /ask` takes `{ q, mode?, tune?, contextOnly? }` as
JSON with the token, so an agent can use it too (`dim_context` gives the
sources alone).

**Answer from** picks what the model may use (`mode`):

| | `mode` | Searches DIM | The model may use |
|---|---|---|---|
| My notes only | `notes` (default) | yes | the sources alone; says so when they don't cover it |
| My notes, then general knowledge | `mixed` | yes | the sources first, cited; then its own knowledge, in a paragraph beginning "Beyond your notes:" |
| General knowledge (no search) | `general` | no | its own knowledge: a plain chat, no sources listed |

`general` sends only the question and the last few exchanges to the model,
nothing from the store. Retrieval only (`contextOnly`) always searches, so it
overrides `general`. General questions show the model's limits more than
questions about your notes do: a hosted model in `ASK_PROVIDERS` (below)
answers them better than a small local one.

A public Ask, with no login, searching only public material and answering in
Danny's voice, is at `/ask/public/`: see `docs/public-ask.md`.

Ask retrieves less than `/context.json` by default (6 items, 600 characters
each; `ASK_CONFIG.retrieval`) because the model must read it all: a CPU-only
Ollama takes about a second per ten prompt tokens.

### Choosing the model

`ASK_PROVIDERS` in `.env` lists the models in order of preference, for example
`ASK_PROVIDERS=mistral,groq,ollama` (after danja/peasant). Each question goes to
the first that is available. A provider that is rate-limited (429, or a
`Retry-After`), failing (5xx, timeout) is skipped for `ASK_CONFIG.coolOffMs`
and the next one asked; one refused with 401/402/403 is dropped until the
server restarts. The answer is labelled with the model that gave it, and when
all fail the error lists why.

| Name | Key | Defaults |
|---|---|---|
| `mistral` `groq` `openrouter` `google` `huggingface` `nvidia` | `<NAME>_API_KEY` (`GEMINI_API_KEY`, `HF_TOKEN`) | base URL and model as for bookmark summaries (`src/gnamgnam/enrich/summarise/providers.js`); override with `<NAME>_BASE_URL`, `<NAME>_MODEL`, `<NAME>_MAX_TOKENS` |
| `ollama` | `OLLAMA_URL` | model `ASK_MODEL` (`qwen2.5:3b`) |
| `llamacpp` | `LLAMACPP_URL` | model `LLAMACPP_MODEL` (`qwen2.5:3b`); see [llamacpp.md](llamacpp.md) |
| `custom` | `CUSTOM_API_KEY` | `CUSTOM_BASE_URL` and `CUSTOM_MODEL` required |

Unset, Ask uses Ollama alone (llama.cpp if only `LLAMACPP_URL` is set). A named provider with no key is skipped (with a
warning); a list with nothing usable, or an unknown name, stops the server
starting. Hosted providers receive the retrieved sources, i.e. parts of your
notes, bookmarks and tasks, so nothing is used unless it is named here (not
`LLM_PROVIDERS`, which serves bookmark summaries), and the Ask page lists the
hosted providers it may use. Thinking models spend part of the reply budget on
reasoning, hence the 2048-token defaults for several providers.

## Appointments

When the owner asks, appointments matching the question are added to the
sources, read live from the calendar (`FacetRegistry.ownerContext`, the
calendar's only such hook): see `docs/commands-calendar.md`, "In Ask".
