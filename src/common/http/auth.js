import fs from 'fs'
import { randomBytes, timingSafeEqual, createHash } from 'crypto'
import { parseAccounts, writeRefusal } from './access.js'

/**
 * Who may write. The owner's secret is DIM_WRITE_TOKEN from .env; other
 * accounts (agents, a guest) have their own tokens and a role
 * (DIM_ACCOUNTS, src/common/http/access.js). Reads stay open unless
 * DIM_PRIVATE. Each request's identity is { user, role, via, csrf }: user is
 * the account id ("owner", "claude"), and it is the actor in the change log.
 *
 *   - Scripts: `Authorization: Bearer <token>`, or HTTP Basic with the token
 *     as the password (any user name).
 *   - Browser: POST /login with the token sets a session cookie (HttpOnly,
 *     SameSite=Lax, so opening DIM from another app keeps you logged in).
 *     Every form then carries a per-session CSRF token, checked on each
 *     write — the cookie alone never authorises one.
 *
 * Sessions can be kept in a file (sessionFile) so a restart doesn't log
 * every device out. It holds hashes of the session ids, never the ids, and
 * is ignored once DIM_WRITE_TOKEN changes.
 *
 * With no DIM_WRITE_TOKEN, writes are disabled (every write answers 403 and
 * says why) rather than open.
 */

export const SESSION_COOKIE = 'dim_session'
export const SESSION_TTL_MS = 30 * 24 * 3600 * 1000
export const MIN_TOKEN_LENGTH = 16

function digest (value) {
  return createHash('sha256').update(String(value), 'utf8').digest()
}

/** Constant-time string comparison (hashing first equalises lengths). */
export function safeEqual (a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  return timingSafeEqual(digest(a), digest(b))
}

export function parseCookies (header = '') {
  const out = {}
  for (const part of String(header).split(';')) {
    const eq = part.indexOf('=')
    if (eq === -1) continue
    const key = part.slice(0, eq).trim()
    if (!key) continue
    // Any site on this host can set cookies we receive; a malformed one is
    // skipped, never allowed to throw.
    try {
      out[key] = decodeURIComponent(part.slice(eq + 1).trim())
    } catch { /* not ours to fix */ }
  }
  return out
}

export class Auth {
  /**
   * privateReads: every page needs a login, not only writes (DIM_PRIVATE=1;
   * for anything beyond localhost). secureCookie: the session cookie is
   * https-only (set when DIM_ORIGIN is https).
   */
  constructor ({ token = null, accounts = [], now = () => Date.now(), secureCookie = false, privateReads = false, sessionFile = null } = {}) {
    if (token && token.length < MIN_TOKEN_LENGTH) {
      throw new Error(`DIM_WRITE_TOKEN must be at least ${MIN_TOKEN_LENGTH} characters`)
    }
    if (privateReads && !token) throw new Error('DIM_PRIVATE needs DIM_WRITE_TOKEN: otherwise nobody could log in')
    if (accounts.length && !token) throw new Error('DIM_ACCOUNTS needs DIM_WRITE_TOKEN: the owner comes first')
    const tokens = new Set([token])
    for (const a of accounts) {
      if (a.token.length < MIN_TOKEN_LENGTH) throw new Error(`${a.id}'s token must be at least ${MIN_TOKEN_LENGTH} characters`)
      if (tokens.has(a.token)) throw new Error(`${a.id}'s token is already another account's`)
      tokens.add(a.token)
    }
    this.token = token || null
    this.accounts = token ? [{ id: 'owner', role: 'owner', token }, ...accounts] : []
    this.now = now
    this.secureCookie = secureCookie
    this.privateReads = privateReads
    this.sessionFile = sessionFile
    this.sessions = this.#load() // hash of session id → { csrf, expires }
  }

  static fromEnv (env = process.env, { sessionFile = null } = {}) {
    return new Auth({
      token: env.DIM_WRITE_TOKEN || null,
      accounts: parseAccounts(env),
      secureCookie: /^https:/i.test(env.DIM_ORIGIN ?? ''),
      privateReads: /^(1|true|yes)$/i.test(env.DIM_PRIVATE ?? ''),
      sessionFile
    })
  }

  get #tokenDigest () {
    return this.token ? digest(`sessions:${this.token}`).toString('hex') : null
  }

  #load () {
    if (!this.sessionFile) return new Map()
    try {
      const saved = JSON.parse(fs.readFileSync(this.sessionFile, 'utf8'))
      if (saved.token !== this.#tokenDigest) return new Map() // a new token logs everyone out
      return new Map(Object.entries(saved.sessions ?? {}).filter(([, s]) => s.expires > this.now()))
    } catch {
      return new Map()
    }
  }

  #save () {
    if (!this.sessionFile) return
    try {
      const sessions = Object.fromEntries([...this.sessions].filter(([, s]) => s.expires > this.now()))
      fs.writeFileSync(this.sessionFile, JSON.stringify({ token: this.#tokenDigest, sessions }), { mode: 0o600 })
    } catch (error) {
      console.error(`[auth] could not save sessions to ${this.sessionFile}: ${error.message}`)
    }
  }

  get writesEnabled () {
    return Boolean(this.token)
  }

  /** The account a presented token belongs to, or null. Every token is compared, to keep the time even. */
  verify (candidate) {
    let found = null
    for (const a of this.accounts) if (safeEqual(String(candidate ?? ''), a.token) && !found) found = a
    return found
  }

  #account (id) {
    return this.accounts.find(a => a.id === id) ?? null
  }

  // A session is tied to its account's token: a changed token ends it.
  #sessionKey (account) {
    return digest(`session:${account.id}:${account.token}`).toString('hex').slice(0, 16)
  }

  /**
   * Who is asking. → { user, role, via, csrf }
   *   via: 'bearer' | 'basic' | 'session' | null
   */
  identify (request) {
    const nobody = { user: null, role: null, via: null, csrf: null }
    const as = (account, via, csrf = null) => account ? { user: account.id, role: account.role, via, csrf } : nobody
    const header = String(request.headers.authorization ?? '')
    if (header.startsWith('Bearer ')) return as(this.verify(header.slice(7).trim()), 'bearer')
    if (header.startsWith('Basic ')) {
      const decoded = Buffer.from(header.slice(6).trim(), 'base64').toString('utf8')
      return as(this.verify(decoded.slice(decoded.indexOf(':') + 1)), 'basic')
    }
    const id = parseCookies(request.headers.cookie)[SESSION_COOKIE]
    const key = id ? digest(id).toString('hex') : null
    const session = key ? this.sessions.get(key) : null
    // Sessions from before accounts carry no user: they were the owner's.
    const account = session ? this.#account(session.user ?? 'owner') : null
    const current = account && (session.user ? session.key === this.#sessionKey(account) : account.role === 'owner')
    if (session && session.expires > this.now() && current) {
      return as(account, 'session', session.csrf)
    }
    if (session) {
      this.sessions.delete(key)
      this.#save()
    }
    return { user: null, via: null, csrf: null }
  }

  /**
   * May this request write? Header credentials suffice; a session also
   * needs the matching CSRF token from the body (`_csrf`) or X-CSRF-Token.
   * → { ok: true, identity } | { ok: false, status, error }
   */
  authorise (request, body = {}) {
    if (!this.writesEnabled) {
      return { ok: false, status: 403, error: 'Writes are disabled: set DIM_WRITE_TOKEN in .env and restart' }
    }
    const identity = this.identify(request)
    if (!identity.user) return { ok: false, status: 401, error: 'Log in, or send the write token' }
    const path = new URL(request.url ?? '/', 'http://dim').pathname.replace(/\/$/, '') || '/'
    const refused = writeRefusal(identity, path)
    if (refused) return { ok: false, status: 403, error: refused }
    if (identity.via === 'session') {
      const presented = body._csrf ?? request.headers['x-csrf-token']
      if (!safeEqual(String(presented ?? ''), identity.csrf)) {
        return { ok: false, status: 403, error: 'Missing or stale form token; reload the page and try again' }
      }
    }
    return { ok: true, identity }
  }

  /** Start a browser session for an account (from verify). → Set-Cookie header value. */
  login (account = this.accounts[0]) {
    if (!account) throw new Error('No account to log in')
    const id = randomBytes(32).toString('base64url')
    this.sessions.set(digest(id).toString('hex'), { csrf: randomBytes(24).toString('base64url'), expires: this.now() + SESSION_TTL_MS, user: account.id, key: this.#sessionKey(account) })
    this.#save()
    return this.#cookie(id, Math.floor(SESSION_TTL_MS / 1000))
  }

  logout (request) {
    const id = parseCookies(request.headers.cookie)[SESSION_COOKIE]
    if (id && this.sessions.delete(digest(id).toString('hex'))) this.#save()
    return this.#cookie('', 0)
  }

  #cookie (value, maxAge) {
    return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${this.secureCookie ? '; Secure' : ''}`
  }
}

export default Auth
