/**
 * Tunable constants for DIM. Copied from plugin-universe config/preferences.js,
 * trimmed to what bookmarks need.
 */
export const RETRIEVAL_CONFIG = {
  lexicalWeight: 1.0,
  vectorWeight: 0.7,
  minSimilarity: 0.58,
  candidateLimit: 200,
  defaultPageSize: 20,
  maxPageSize: 100
}

export const SOURCE_PRECEDENCE = {
  measurement: 60,
  discovery: 50,
  vendor: 40,
  registry: 30,
  curated: 20,
  user: 10
}

export const HARVEST_CONFIG = {
  requestIntervalMs: 1000,
  hostConcurrency: 1,
  userAgent: 'dim-harvester/0.1 (+http://localhost:4110/about/crawler)',
  requestTimeoutMs: 30000,
  maxRetries: 3
}

export const EMBEDDING_CONFIG = {
  requestTimeoutMs: 60000,
  maxRetries: 3,
  retryBackoffMs: 500,
  batchSize: 32
}

export const ENRICH_CONFIG = {
  summaryMaxChars: 1000,
  markdownMaxChars: 4000,
  keywordMax: 12,
  extractMaxChars: 20000,
  fetchMaxBytes: 2 * 1024 * 1024,
  cacheTtlMs: 30 * 24 * 3600 * 1000,
  summariser: 'ollama',
  model: 'qwen2.5:3b',
  promptVersion: 'summary-v1',
  // LLM summarisers (Ollama and remote OpenAI-compatible):
  llmInputChars: 6000, // page text sent per request
  llmMaxTokens: 300, // reply budget
  llmFailureLimit: 5, // consecutive failures before the LLM is skipped for the rest of the run
  ollamaTimeoutMs: 120000,
  llamacppTimeoutMs: 120000,
  llamacppMaxRetries: 1, // enough for a 503 while the model loads
  // Before summarising, llama.cpp's model list is asked whether the model is
  // loaded; if not (bin/qwen.sh stop), the offline summary is used at once
  // instead of the router loading it back onto the GPU. The answer is kept
  // for llamacppReadyCacheMs so a run of saves asks once.
  llamacppReadyTimeoutMs: 3000,
  llamacppReadyCacheMs: 15000,
  remoteTimeoutMs: 60000,
  remoteRequestIntervalMs: 2000, // pacing for free tiers
  // Transient failures (429, 500, 502, 503, 504, network errors) are retried
  // with exponential backoff: base, 2×base, 4×base … capped, or Retry-After.
  remoteMaxRetries: 4,
  remoteRetryBaseMs: 5000,
  remoteRetryCapMs: 60000,
  // LLM_PROVIDERS rotation: longest wait for one bookmark when every provider is cooling down.
  rotationMaxWaitMs: 180000,
  // Longest one bookmark may take (fetch + summarise, including the rotation
  // wait above); a stalled connection is then given up on, not waited for forever.
  bookmarkDeadlineMs: 300000,
  checkpointEvery: 100
}

/** News (docs/commands-news.md). */
export const NEWS_CONFIG = {
  pollIntervalMinutes: 60, // a feed is polled at most this often
  maxBackoffMinutes: 24 * 60, // failures double the wait, up to this
  concurrency: 4, // hosts polled at the same time; one request per host at a time
  perHostIntervalMs: 2000,
  requestTimeoutMs: 20000,
  maxBytes: 5 * 1024 * 1024,
  maxItemsPerPoll: 100, // newest first; a feed dumping its archive is capped
  firstPollUnreadDays: 14, // on subscribing, older items start as read
  retentionDays: 90, // prune: items first seen longer ago go, unless starred; posts older than this aren't stored
  firstPollKeep: 5, // except a new subscription's newest few, however old, to show what it's like
  quietAfterDays: 30, // no post for this long: polled only every quietPollMinutes
  quietPollMinutes: 24 * 60,
  parkAfterFailures: 3, // failures in a row before a feed is set aside (refused and gone: at once)
  // Feeds found on bookmarked pages (the feed inbox; bin/feed-scan.js):
  discoverMaxPerPage: 3, // a page's own feeds, comment feeds left out
  discoverSkipHosts: ['github.com', 'gist.github.com', 'gitlab.com'], // every page has a feed of little interest (commits)
  scanPagesPerHost: 3, // pages tried per site before giving up on it (stops at the first that has a feed)
  scanMaxBytes: 512 * 1024, // feed links are in the <head>; no need for the whole page
  suggestActiveDays: 365, // a suggested feed with no post for longer is listed apart, as quiet (bin/feed-check.js)
  userAgent: 'dim-news/0.1 (+http://localhost:4110/about/crawler)'
}

/** Graph RAG (src/common/rag): seeds, expansion over links and topics, context size. */
export const RAG_CONFIG = {
  seeds: 8, // top search hits the walk starts from
  hops: 2,
  hopDecay: 0.5, // a node one hop further counts this much less
  fanout: 12, // links followed per node (strongest kinds first)
  topicMembers: 30, // a topic bigger than this is too general to expand through
  topicWeight: 0.4,
  // Resources sharing a #hashtag (the explicit tags an author wrote), skipped when more than `members` use it.
  hashtags: { enabled: true, weight: 0.5, members: 30 },
  kindWeights: { partOf: 0.9, resource: 0.9, related: 0.8, mentions: 0.5 },
  limit: 15, // items returned
  charBudget: 12000, // total passage text
  passageChars: 1500, // per item
  // Optional: spread through embedding neighbours too (helps when explicit links are sparse).
  // Each node's neighbours cost an embedding (about a second on a CPU), so only the best `nodes` per hop are asked.
  similarity: { enabled: false, k: 4, minScore: 0.6, weight: 0.7, nodes: 5 },
  // Optional: clusters of the links/topics graph with an LLM summary each (bin/communities.js builds them).
  communities: { enabled: false, k: 2, minScore: 0.5, memberBoost: 0.5, memberLimit: 5, minSize: 3, summaryModel: 'qwen2.5:3b', summaryTokens: 250, summaryTimeoutMs: 120000, summaryMembers: 25 }
}

/** The tools agents get (src/mcp). */
export const MCP_CONFIG = {
  searchLimit: 10 // dim_search results when none is asked for; 30 came to about 11,000 characters
}

/** The Ask tab (src/ask): a chat over graph RAG, answered by a local model or a hosted one. */
export const ASK_CONFIG = {
  model: 'qwen2.5:3b',
  maxTokens: 700,
  timeoutMs: 300000, // a CPU-only Ollama reads a prompt at roughly 10 tokens a second
  // Lighter retrieval than RAG_CONFIG's, so the prompt stays short enough to answer in reasonable time.
  remoteTimeoutMs: 60000,
  coolOffMs: 20000, // how long a provider that was rate-limited or failed is skipped
  retrieval: { limit: 6, charBudget: 3000, passageChars: 600 },
  historyTurns: 4, // earlier question/answer pairs sent with a new question
  historyChars: 1500, // per answer
  maxQuestion: 2000,
  // Public Ask (/ask/public, no login): answers from material that is public
  // already, in Danny's voice. Only items whose IRI starts with one of these
  // Archive collections' sites are searched and quoted (all checked public:
  // the blogs, and repositories public on GitHub). Add a collection here only
  // when everything in it may be shown to anyone.
  public: {
    collections: ['blog', 'dannyayers', 'elfquake', 'downspout', 'repos', 'elfquake-blog', 'elfquake-org', 'hyperdata-blog'],
    // More text per source than the owner's Ask: the local model answers in seconds,
    // and a post's key detail is often past its first paragraph.
    retrieval: { limit: 6, charBudget: 6000, passageChars: 1200, seeds: 24 },
    // Public, but not material: an item whose IRI contains one of these is left out
    // (the voice guide names most projects, so it matched everything).
    exclude: ['/docs/danify.md'],
    maxQuestion: 500,
    maxWaiting: 2, // questions queued behind the one being answered; more get "busy" (the model is one CPU)
    // The public graph (/ask/public/graph/): where it starts without a search, and how much it shows.
    graph: {
      hubs: ['ELFQuake', 'Postcraft', 'Transmissions', 'modular synth', 'semantic web', 'seismometer'],
      limits: {
        seeds: 8, // start nodes for a search
        perSeed: 4, // neighbours drawn with each start node
        links: 12, // per node, of each kind
        similar: 6,
        topic: 6,
        topicMembers: 30, // a bigger topic is too general to draw
        minScore: 0.55,
        snippet: 320, // characters of text in a node's panel
        waitMs: 8000 // longest wait for an embedding
      }
    }
  }
}

// Projects (Phase 15): how often each is due a review when it has no
// cadence of its own (days); done projects are never due.
export const PROJECT_CONFIG = {
  reviewEvery: { active: 7, paused: 30, someday: 90 },
  // Repositories whose clone saw no commit for this long count as quiet.
  quietDays: 14,
  // Repository owners that are you (GitHub user or organisation names). A
  // clone whose remote has another owner is someone else's code (JUCE, …):
  // listed apart, not offered first as a project. Clones with no remote count as yours.
  owners: ['danja']
}

/**
 * Goals (src/common/goals): the outline that says what helps what, and how
 * much worth passes along each kind of edge (0 to 1) from what is helped to
 * what helps it. An item is #greatly or #slightly by a hashtag, else normal.
 */
export const GOALS_CONFIG = {
  outline: 'goals',
  strengths: { greatly: 0.95, normally: 0.8, slightly: 0.4 },
  // From a task to the ones it waits on: without them it can't be done.
  neededBy: 0.95
}

// Suggested links between tasks and projects (bin/suggest-links.js). A local
// server only. Reasoning models think before the answer: allow for it.
export const SUGGEST_CONFIG = { server: 'basalt', maxTokens: 16000, timeoutMs: 600000 }

// The archive (src/archive): outside writing read from its own dataset.
export const ARCHIVE_CONFIG = {
  // Posts are held in memory this long before the blog's store is read again.
  cacheMinutes: 10
}

export const RELATED_CONFIG = {
  // How long a page waits for its text to be embedded for "Related" before
  // showing without it (the embedding finishes and is cached for next time).
  // Embedding requests themselves allow far longer, for a model still loading.
  pageWaitMs: 4000
}

/**
 * Intent rules (bin/intent.js, docs/intent.md): what an outline heading or a
 * tag says about why a bookmark was saved. Patterns are case-insensitive.
 *
 * - projectHeadings: a top-level heading whose children are projects; the
 *   child heading is what the bookmark was for.
 * - headings: a heading anywhere above the bookmark that says what kind of
 *   reason it was; the deepest match wins. `project` names a Farelo project
 *   by title, when the heading says which.
 * - tags: the same, from the bookmark's own tags.
 */
export const INTENT_CONFIG = {
  method: 'rules-v1',
  projectHeadings: ['^software projects$', '^writing projects$', '^real-world projects$', '^farelo$', '^\\*\\*finished/retired\\*\\*$'],
  headings: [
    { match: '^cited in elfquake', purpose: 'toCite', project: 'ELFQuake', confidence: 0.95 },
    { match: '^references?$|^reference\\b', purpose: 'reference', confidence: 0.8 },
    { match: '\\btodo\\b|^to ?do$', purpose: 'toTry', confidence: 0.7 },
    { match: 'to read up|\\blearn\\b', purpose: 'toLearn', confidence: 0.8 },
    { match: '\\bideas?\\b', purpose: 'inspiration', confidence: 0.7 },
    { match: '^(music|synth|lockpicking|ham radio|treadmill)$', purpose: 'personal', confidence: 0.7 }
  ],
  tags: [
    { tag: 'elfquake', purpose: 'forProject', project: 'ELFQuake', confidence: 0.85 },
    { tag: 'data-source', purpose: 'reference', confidence: 0.7 },
    { tag: 'to-learn', purpose: 'toLearn', confidence: 0.85 },
    { tag: 'tutorial', purpose: 'toLearn', confidence: 0.7 },
    { tag: 'todo', purpose: 'toTry', confidence: 0.7 },
    { tag: 'fork', purpose: 'toTry', confidence: 0.5 },
    { tag: 'music-room', purpose: 'personal', confidence: 0.8 },
    { tag: 'music', purpose: 'personal', confidence: 0.6 }
  ],
  // A project heading alone: material for that project.
  projectConfidence: 0.75,
  // The model pass (bin/intent-model.js) may also name these, current work the
  // store has a document for; and never these, to-do items imported as projects.
  modelProjects: [
    { title: 'Transmissions', iri: 'https://github.com/danja/transmissions/blob/main/README.md', note: 'RDF-configured pipeline framework, JavaScript' },
    { title: 'Transmission', iri: 'https://github.com/danja/transmission/blob/main/README.md', note: 'generative audio workstation, VST3 plugins, MIDI' },
    { title: 'Downspout', iri: 'https://github.com/danja/downspout/blob/main/README.md', note: 'generative music plugins' },
    { title: 'Postcraft', iri: 'http://danny.ayers.name/entries/2024-12-20_postcraft', note: 'static site builder for his blog' }
  ],
  // Pass 3 (bin/intent-posts.js): Danny's own writing, by the site its IRIs are on.
  writingSites: ['danny.ayers.name', 'dannyayers.com', 'elfquake.wordpress.com', 'elfquake.org', 'hyperdata.it'],
  notCandidates: ['^refactoring$', '^implement ', '^pick another', '^toblog$', '^app ideas', '^fun stuff$']
}
