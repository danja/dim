import { htmlText } from './htmlText.js'

const JSON_FIRST = 'application/json, text/markdown;q=0.9, text/plain;q=0.8, */*;q=0.5'
// For reading: a page that can be Markdown is easier to read, and to cut, than JSON.
export const MARKDOWN_FIRST = 'text/markdown, application/json;q=0.9, text/plain;q=0.8, */*;q=0.5'

/** Make a request to DIM as the caller. → { status, type, body } */
export async function dim (ctx, method, path, { body, accept = JSON_FIRST } = {}) {
  const res = await ctx.fetch(`${ctx.base}${path}`, {
    method,
    headers: {
      authorization: ctx.authorization,
      accept,
      ...(body === undefined ? {} : { 'content-type': 'application/json' })
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    redirect: 'follow'
  })
  const type = res.headers.get('content-type') ?? ''
  const raw = await res.text()
  return { status: res.status, type, body: /html/.test(type) ? htmlText(raw) : raw }
}
