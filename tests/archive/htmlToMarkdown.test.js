import { describe, it, expect } from 'vitest'
import { htmlToMarkdown } from '../../src/archive/htmlToMarkdown.js'

describe('htmlToMarkdown', () => {
  it('turns a 2000s blog post into Markdown', () => {
    const html = `<div><p>Reading this
<a href="http://www.xml.com/pub/a/x.html">piece</a> from Simon, I hit a
speedbump:</p>
<blockquote>
  <p>The dreams of XML hypertext are dead.</p>
  <p>Second para.</p>
</blockquote>
<p>A New Gold Dream in the form of <em><strong>hyperdata</strong></em> &amp; <strike>concepts &amp;</strike> URIs.<br></br>Next line, *nix.</p>
<ul><li>one</li><li>two <code>a*b</code></li></ul>
<pre>x = 1
if x &lt; 2: go()</pre>
<p><img src="http://x.org/a.png" alt="A pic"> <a href="javascript:evil()">bad</a></p></div>`
    expect(htmlToMarkdown(html)).toBe(`Reading this [piece](http://www.xml.com/pub/a/x.html) from Simon, I hit a speedbump:

> The dreams of XML hypertext are dead.
>
> Second para.

A New Gold Dream in the form of ***hyperdata*** & ~~concepts &~~ URIs.
Next line, \\*nix.

- one
- two \`a*b\`

\`\`\`
x = 1
if x < 2: go()
\`\`\`

![A pic](http://x.org/a.png) bad`)
  })

  it('copes with nothing', () => {
    expect(htmlToMarkdown('')).toBe('')
    expect(htmlToMarkdown(null)).toBe('')
  })
})

describe('fixMojibake', () => {
  it('repairs UTF-8 read as cp1252, and leaves real accents alone', async () => {
    const { fixMojibake } = await import('../../src/archive/htmlToMarkdown.js')
    expect(fixMojibake('cafÃ© and itâ€™s')).toBe('café and it’s')
    expect(fixMojibake('café, naïve “quoted”')).toBe('café, naïve “quoted”')
    expect(fixMojibake('plain')).toBe('plain')
    expect(fixMojibake('a “data bindingâ€? from')).toBe('a “data binding” from')
  })

  it('keeps a paragraph that starts with a dash as text', async () => {
    const { htmlToMarkdown } = await import('../../src/archive/htmlToMarkdown.js')
    expect(htmlToMarkdown('<p>- <em>a summary</em></p><p>- but then</p>')).toBe('\\- *a summary*\n\n\\- but then')
  })
})
