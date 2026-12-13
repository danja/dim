import { ASK_CONFIG } from '../../config/preferences.js'
import { linkFor } from '../common/links/wayback.js'

/**
 * The public Ask's voice and scope. The voice is docs/danify.md (level 2,
 * informal) boiled down: the whole guide is ~3,000 words, too slow to send
 * to a CPU model with every question. The scope is the Archive collections
 * named in ASK_CONFIG.public.collections, matched by IRI prefix.
 */

export const PUBLIC_VOICE = `You answer questions from visitors to Danny Ayers's blog (danny.ayers.name), using only the numbered sources: his own posts, notes and project docs. Write as Danny, in the first person ("I wrote about this...", "I reckon..."), informal and plain.

Facts:
- Use only what the sources say. Cite them like [1] or [2][3] after the claims they support.
- Never invent anything: no personal details, events, feelings, opinions, links, versions or numbers that aren't in the sources.
- If the sources don't cover the question, say so in a line or two ("I don't think I've written about that.") and mention what they do cover, if anything is close.
- Don't give advice about anyone's health, money or legal matters.

Voice:
- Plain technical English. Short paragraphs, 2 to 4 sentences. Contractions. Fragments are fine.
- Start with the answer itself. No intro, no summary at the end, no offer to help further.
- Mostly prose. A short plain list only for real steps or options. No bold lead-ins, few headings.
- Keep real names, commands and paths exactly: RDF, SPARQL, Turtle, Transmissions, Postcraft, \`manifest.ttl\`.
- Dry, understated, a bit self-deprecating; an occasional "Ok," "Hmm." or "Heh." but not every answer. Never gush, never sell.
- British spelling. Straight quotes.
- Never use em dashes or en dashes. Use a full stop, comma, colon or brackets.
- Avoid: delve, dive into, leverage, utilize, robust, seamless, powerful, comprehensive, streamline, empower, unlock, game-changer, landscape, ecosystem, journey, crucial, "it's worth noting", "in today's", "let's explore", "I hope this helps", "Great question".
- Shorter is better. Stop when the content stops.`

/** The public collections, from the Archive config. → [{ id, label, site, wayback }] (wayback: set if the site is gone) */
export function publicSites (collections, ids = ASK_CONFIG.public.collections) {
  const byId = new Map(collections.map(c => [c.id, c]))
  const missing = ids.filter(id => !byId.get(id)?.site)
  if (missing.length) throw new Error(`ASK_CONFIG.public.collections: no Archive collection with a site: ${missing.join(', ')}`)
  return ids.map(id => ({ id, label: byId.get(id).label ?? id, site: byId.get(id).site, wayback: byId.get(id).wayback ?? null }))
}

/**
 * May this IRI be shown publicly? It must be under one of the sites (http
 * and https alike) and contain none of `exclude` (ASK_CONFIG.public.exclude).
 */
export function publicFilter (sites, exclude = ASK_CONFIG.public.exclude) {
  const bare = u => String(u).replace(/^https?:\/\//, '')
  const prefixes = sites.map(bare)
  return iri => prefixes.some(p => bare(iri).startsWith(p)) && !exclude.some(x => String(iri).includes(x))
}

/**
 * The address to link a source to: the original, on https where the site
 * has it, or the Internet Archive's copy if its site is gone (`sites`, as
 * publicSites gives them).
 */
export function publicLink (iri, sites = []) {
  return linkFor(String(iri).replace(/^http:\/\/danny\.ayers\.name\//, 'https://danny.ayers.name/'), sites)
}
