/**
 * Who may do what: three roles, decided by path. The owner (DIM_WRITE_TOKEN)
 * may do everything; other accounts (DIM_ACCOUNTS, read by parseAccounts)
 * are editors or readers.
 *
 *   editor  reads and writes; no deletes, no admin, nothing owner-only
 *   reader  reads; may ask questions (POST /ask), nothing else
 *
 * Owner-only: the calendar, and the journal (/day, /week), which is drawn
 * from the change log and so names appointments.
 */

export const ROLES = Object.freeze(['owner', 'editor', 'reader'])

const OWNER_ONLY = /^\/(calendar|day|week)(\/|\.|$)/
// POSTs that only read: answering a question, explaining a suggestion.
const READ_LIKE = /^\/(ask|farelo\/next\/explain)$/
// Writes kept for the owner: anything deleted, and settings.
// Also why bookmarks were saved: the owner's own reasons, not an editor's call.
const OWNER_WRITES = /(\/delete|^\/news\/admin|^\/farelo\/next\/weights\/reset|^\/gnamgnam\/why)$/

const ID = /^[a-z][a-z0-9-]{0,31}$/

export const isOwnerOnly = path => OWNER_ONLY.test(path)

/** May this identity see this page? Anonymous requests are the routes' business (they ask for a login). */
export function mayRead (identity, path) {
  return !identity?.user || identity.role === 'owner' || !isOwnerOnly(path)
}

/** Why this identity may not POST to this path, or null if it may. */
export function writeRefusal (identity, path) {
  const { user, role } = identity
  if (role === 'owner') return null
  if (isOwnerOnly(path)) return `This is the owner's only (signed in as ${user})`
  if (READ_LIKE.test(path)) return null
  if (role === 'reader') return `${user} may read but not change anything`
  if (OWNER_WRITES.test(path)) return `Only the owner may delete or change settings (signed in as ${user})`
  return null
}

/**
 * DIM_ACCOUNTS: "claude:editor, friend:reader"; each account's token in
 * DIM_TOKEN_<ID> (upper case, - as _). Anything wrong is an error, not a
 * skipped account. → [{ id, role, token }]
 */
export function parseAccounts (env = process.env) {
  const list = String(env.DIM_ACCOUNTS ?? '').split(',').map(s => s.trim()).filter(Boolean)
  const seen = new Set()
  return list.map(entry => {
    const [id, role, ...rest] = entry.split(':').map(s => s.trim())
    if (rest.length || !ID.test(id ?? '')) throw new Error(`DIM_ACCOUNTS: "${entry}" isn't id:role (id: lower case letters, digits, -)`)
    if (id === 'owner') throw new Error('DIM_ACCOUNTS: "owner" is DIM_WRITE_TOKEN\'s account')
    if (!['editor', 'reader'].includes(role)) throw new Error(`DIM_ACCOUNTS: ${id}'s role must be editor or reader, not "${role ?? ''}"`)
    if (seen.has(id)) throw new Error(`DIM_ACCOUNTS: ${id} is listed twice`)
    seen.add(id)
    const name = `DIM_TOKEN_${id.toUpperCase().replace(/-/g, '_')}`
    const token = env[name]
    if (!token) throw new Error(`DIM_ACCOUNTS lists ${id}: set ${name} in .env`)
    return { id, role, token }
  })
}
