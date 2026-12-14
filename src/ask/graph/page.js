import { esc } from '../../common/http/respond.js'

/**
 * The public graph page. Without JS it's a list: the start nodes, each with
 * its neighbours, linking to the originals and to Ask. graph.js draws the
 * same data (embedded as JSON, not a script) and grows it on click. Links
 * are relative, so it works at /ask/public/graph/ and behind a proxy at
 * /ask/graph/ alike.
 */

const TITLE = 'A graph of Danny\'s notes'
const KINDS = { link: 'linked with', similar: 'similar to', topic: 'shares' }

export const askHref = title => `../?q=${encodeURIComponent(`Tell me about "${title}"`)}`

const ASKS = /\?\s*$|^(what|how|why|when|where|who|which|is|are|was|were|do|does|did|can|could|should|would|have|has|tell|explain|describe|compare)\b/i

/** A search as a question for Ask: a question stays one; words become "What have I written about …?" */
export const questionFor = q => ASKS.test(q.trim()) ? q.trim() : `What have I written about ${q.trim()}?`

function item (n, edges, byIri) {
  const meta = [n.collection?.label, n.date].filter(Boolean).join(' · ')
  const out = edges.filter(e => e.from === n.iri && byIri.has(e.to))
  return `<li data-iri="${esc(n.iri)}"><a href="${esc(n.url)}">${esc(n.title)}</a>${meta ? ` <span class="meta">${esc(meta)}</span>` : ''} <a class="ask" href="${esc(askHref(n.title))}">Ask about this</a>${out.length
    ? `\n<ul>${out.map(e => {
      const m = byIri.get(e.to)
      return `<li><span class="meta">${esc(KINDS[e.kind] ?? e.kind)}${e.label ? ` (${esc(e.label)})` : ''}:</span> <a href="${esc(m.url)}">${esc(m.title)}</a></li>`
    }).join('')}</ul>`
    : ''}</li>`
}

// A search's written answer comes first. graph.js fetches it from the
// public Ask (whose rate limit is the strict one); without JS, a link to it.
const answerSection = question => `<section id="answer" class="reply" aria-labelledby="answer-h" data-question="${esc(question)}">
<h2 id="answer-h">${esc(question)}</h2>
<div class="answer" aria-live="polite"><p><a href="${esc(`../?q=${encodeURIComponent(question)}`)}">Get a written answer</a> (it takes a minute or so).</p></div>
</section>`

/** graph: { query, nodes, edges } from graphData.start. */
export function renderGraphPage ({ graph, error = null }) {
  const byIri = new Map(graph.nodes.map(n => [n.iri, n]))
  const seeds = graph.nodes.filter(n => n.seed)
  const data = JSON.stringify(graph).replace(/</g, '\\u003c')
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${TITLE}</title>
<link rel="stylesheet" href="../style.css">
<link rel="stylesheet" href="graph.css">
<script type="module" src="graph.js"></script>
</head>
<body>
<main class="wide">
<h1>${TITLE}</h1>
<p class="note">My blog posts, old blogs and project docs, and what connects them: links between them, similar subjects, shared topics. Click a node to open it up and see its neighbours. <a href="../">Ask a question</a> instead, or see <a href="https://github.com/danja/dim">DIM</a>, which this runs on.</p>
<form method="get" action="./" class="find">
<label for="gq">A question, or a few words to start from</label>
<input id="gq" name="q" type="search" value="${esc(graph.query ?? '')}" maxlength="200" placeholder="e.g. How did the jam jar seismometer work?">
<button>Go</button>
</form>
${error ? `<p class="problem" role="alert">${esc(error)}</p>` : ''}
${graph.query && seeds.length ? answerSection(questionFor(graph.query)) : ''}
<div id="graph" class="graph" hidden>
<canvas id="canvas" aria-hidden="true"></canvas>
<div class="controls">
<button type="button" data-zoom="in" aria-label="Zoom in">+</button>
<button type="button" data-zoom="out" aria-label="Zoom out">−</button>
<button type="button" data-zoom="fit">Fit</button>
</div>
<fieldset class="legend"><legend>Show</legend>
<label><input type="checkbox" name="kind" value="link" checked> <span class="key key-link"></span> links</label>
<label><input type="checkbox" name="kind" value="similar" checked> <span class="key key-similar"></span> similar</label>
<label><input type="checkbox" name="kind" value="topic" checked> <span class="key key-topic"></span> topic or tag</label>
</fieldset>
</div>
<section id="panel" class="panel" aria-live="polite" hidden></section>
<section class="list">
<h2>${seeds.length ? (graph.query ? `Found for "${esc(graph.query)}"` : 'Where to start') : 'Nothing found'}</h2>
<ul id="list">${seeds.map(n => item(n, graph.edges, byIri)).join('\n')}</ul>
</section>
<script type="application/json" id="graph-data">${data}</script>
</main>
</body>
</html>
`
}
