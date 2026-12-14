/**
 * Sentences in Danny's writing that say why (docs/intent.md, pass 3): "I
 * need…", "because…", "the idea is…". Cheap, by pattern, to choose which
 * posts are worth a model's time and to give it the sentences to read.
 */

const MOTIVE = new RegExp([
  "\\bI(?:'d| would)? (?:really )?(?:need|want|wanted|needed|hope|hoped|plan|planned|intend|intended)\\b",
  "\\bI'm (?:trying|hoping|planning|aiming|interested|keen)\\b",
  '\\bI (?:am|was) (?:trying|hoping|planning|aiming|interested|keen)\\b',
  '\\b(?:prompted|motivated|inspired|driven) by\\b',
  '\\bthe (?:idea|aim|goal|plan|point|motivation|reason|purpose)(?: here| of (?:this|it))? (?:is|was)\\b',
  '\\b(?:the reason|that\'s why|which is why|this is why|so that I|in order to)\\b',
  '\\bwhy I\\b',
  '\\bbecause I\\b'
].join('|'), 'i')

/** Plain sentences from Markdown: code, images and link addresses dropped. */
export function sentences (text) {
  return String(text)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#+\s.*$/gm, ' ')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z"'“(])/)
    .map(s => s.trim())
    .filter(s => s.length >= 25 && s.length <= 400)
}

/** The sentences that state a reason, at most `limit`. */
export function motives (text, { limit = 6 } = {}) {
  return sentences(text).filter(s => MOTIVE.test(s)).slice(0, limit)
}
