import { esc } from '../common/http/respond.js'
import { answerHtml } from './render.js'
import { publicLink } from './publicVoice.js'

/**
 * The public Ask page: standalone (no tabs, no login link), meant to be
 * served by another site's proxy (danny.ayers.name/ask/). Every link is
 * relative or absolute to the original material, never to DIM's own pages,
 * so it works under any prefix that ends in a slash. Works without JS.
 */

const TITLE = 'Ask Danny\'s notes'

function sourceList (sources) {
  if (!sources.length) return ''
  return `<h2>Sources</h2>
<ol class="sources">${sources.map(s => `<li id="src-1-${s.n}"><a href="${esc(s.url)}">${esc(s.title)}</a></li>`).join('\n')}</ol>`
}

/** result: null (just the form), or { question, answer, error, sources, by } */
export function renderPublicAsk ({ result = null, maxQuestion = 500, prefill = '' } = {}) {
  const reply = !result
    ? ''
    : result.error
      ? `<p class="problem" role="alert">${esc(result.error)}</p>`
      : `<section class="reply" aria-label="Answer">
<p class="q"><strong>Q:</strong> ${esc(result.question)}</p>
<div class="answer">${answerHtml(result.answer, 1, result.sources.length, { localHref: () => null })}</div>
${sourceList(result.sources)}
</section>`
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${TITLE}</title>
<link rel="stylesheet" href="style.css">
</head>
<body>
<main>
<h1>${TITLE}</h1>
<p class="note">Answers are written by a small AI model running on my own machine, in my style, from my blog posts and project notes, with links to what it used. It's not me typing, it can get things wrong, and it only knows what I've published. Questions aren't stored.</p>
${reply}
<form method="post" action="./">
<label for="q">Question</label>
<textarea id="q" name="q" rows="3" required maxlength="${maxQuestion}">${esc(result?.error ? result.question ?? '' : prefill)}</textarea>
<button>Ask</button>
</form>
<p class="note">Answers take a while, up to a minute or two.</p>
<p class="note"><a href="graph/">See it as a graph</a>. This runs on <a href="https://github.com/danja/dim">DIM</a>, my personal information manager: an RDF store, a vector index and a bit of graph RAG.</p>
</main>
</body>
</html>
`
}

/** Retrieved items → the numbered public sources. */
export function publicSources (items, sites = []) {
  return items.map((item, i) => ({ n: i + 1, title: item.label, url: publicLink(item.iri, sites), iri: item.iri }))
}
