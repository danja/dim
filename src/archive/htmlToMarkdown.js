/**
 * Old blog HTML → Markdown, for the Archive (DIM renders Markdown and shows
 * raw HTML as text). Covers what a 2000s blog post uses: paragraphs, line
 * breaks, links, emphasis, quotes, lists, headings, code, images, strike;
 * other tags are dropped and their text kept. Not a general converter.
 */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', copy: '©', eacute: 'é', egrave: 'è', agrave: 'à', uuml: 'ü', ouml: 'ö', auml: 'ä' }

export function decodeEntities (s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      try { return String.fromCodePoint(code) } catch { return m }
    }
    return ENTITIES[e.toLowerCase()] ?? m
  })
}

const attr = (tag, name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))?.slice(1).find(v => v !== undefined) ?? null
// Markdown's own characters in running text, so "*nix" stays as written.
// A text that starts like a list item or heading ("- but…") stays text.
const escapeText = s => s.replace(/([\\`*_[\]])/g, '\\$1').replace(/^(\s*)([-+#>]|\d+\.)(?=\s)/, '$1\\$2')

// cp1252's characters for bytes 0x80–0x9F, by character.
const CP1252 = new Map([...'€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F\u0090‘’“”•–—˜™š›œ\u009DžŸ'].map((c, i) => [c, 0x80 + i]))
const UTF8 = new TextDecoder('utf-8', { fatal: true })

/**
 * Text that was UTF-8, read as cp1252/Latin-1 and saved again ("Ã©" for
 * "é", "â€™" for "’"). Each run of non-ASCII characters is turned back into
 * bytes and decoded as UTF-8; a run that doesn't decode cleanly (a real "é")
 * is left as it is.
 */
export function fixMojibake (text) {
  return String(text ?? '').replace(/[\u0080-\uffff]{2,}/g, run => {
    const bytes = []
    for (const c of run) {
      const code = CP1252.get(c) ?? c.codePointAt(0)
      if (code > 0xFF) return run
      bytes.push(code)
    }
    try { return UTF8.decode(Uint8Array.from(bytes)) } catch { return run }
  // A closing quote (bytes E2 80 9D) whose last byte cp1252 has no character
  // for, saved as "?".
  }).replace(/â€\?/g, '”')
}

export function htmlToMarkdown (html) {
  let s = fixMojibake(html)
  // Code first, kept verbatim (entities decoded) behind placeholders.
  const kept = []
  const keep = text => { kept.push(text); return `\uE000${kept.length - 1}\uE000` }
  s = s.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, body) => keep(`\n\n\`\`\`\n${decodeEntities(body.replace(/<[^>]+>/g, '')).replace(/\n+$/, '')}\n\`\`\`\n\n`))
  s = s.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, body) => keep(`\`${decodeEntities(body.replace(/<[^>]+>/g, '')).replace(/`/g, "'")}\``))
  s = s.replace(/<!--[\s\S]*?-->|<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '')
  // Whitespace in HTML source is just a space.
  s = s.replace(/\s+/g, ' ')
  // Text between tags: decode and escape Markdown's characters.
  s = s.replace(/(^|>)([^<]+)(?=<|$)/g, (_, open, text) => open + escapeText(decodeEntities(text)))
  s = s.replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi, (whole, text) => {
    const href = attr(whole, 'href')
    const label = text.replace(/<[^>]+>/g, '').trim()
    return href && /^(https?:|mailto:|\/)/i.test(href) ? `[${label || href}](${decodeEntities(href).replace(/[()\s]/g, c => encodeURIComponent(c))})` : label
  })
  s = s.replace(/<img\b[^>]*>/gi, tag => {
    const src = attr(tag, 'src')
    return src && /^https?:/i.test(src) ? `![${(attr(tag, 'alt') ?? '').replace(/[[\]]/g, '')}](${src.replace(/[()\s]/g, c => encodeURIComponent(c))})` : ''
  })
  s = s.replace(/<(strong|b)\b[^>]*>\s*([\s\S]*?)\s*<\/\1>/gi, (_, t, body) => body ? `**${body}**` : '')
  s = s.replace(/<(em|i|cite)\b[^>]*>\s*([\s\S]*?)\s*<\/\1>/gi, (_, t, body) => body ? `*${body}*` : '')
  s = s.replace(/<(strike|del|s)\b[^>]*>\s*([\s\S]*?)\s*<\/\1>/gi, (_, t, body) => body ? `~~${body}~~` : '')
  s = s.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, body) => `\n\n${'#'.repeat(Math.max(2, Number(n)))} ${body.trim()}\n\n`)
  s = s.replace(/<li\b[^>]*>/gi, '\n- ').replace(/<\/li>/gi, '')
  s = s.replace(/<\/?(ul|ol)\b[^>]*>/gi, '\n\n')
  // DIM renders a single newline as a line break.
  s = s.replace(/<br\s*\/?>(\s*<\/br>)?/gi, '\n')
  s = s.replace(/<\/?(p|div|tr|table|dl|dd|dt|hr)\b[^>]*>/gi, '\n\n')
  // Quotes last, innermost first, once their paragraphs are lines.
  for (let i = 0; i < 5 && /<blockquote/i.test(s); i++) {
    s = s.replace(/<blockquote\b[^>]*>((?:(?!<blockquote)[\s\S])*?)<\/blockquote>/gi, (_, body) => `\n\n${blocks(body).split('\n').map(l => `> ${l}`.trimEnd()).join('\n')}\n\n`)
  }
  s = s.replace(/<[^>]+>/g, '')
  s = blocks(s)
  // Again: some garbling was stored as character references, decoded above.
  return fixMojibake(s.replace(/\uE000(\d+)\uE000/g, (_, i) => kept[Number(i)])).replace(/\n{3,}/g, '\n\n').trim()
}

// Trim each line and collapse runs of blank lines.
function blocks (s) {
  return s.split('\n').map(l => l.replace(/^ +| +$/g, '').replace(/ {2,}(?=\S)/g, ' ')).join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

export default htmlToMarkdown
