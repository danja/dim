#!/usr/bin/env node
import logger from 'loglevel'
import Config from '../src/common/Config.js'
import { buildApp } from '../src/app.js'
import { checkSuggestions } from '../src/news/checkSuggestions.js'

/**
 * Read each feed waiting in the feed inbox once, to see whether it works and
 * when it last had a post. Manage feeds (/news/admin) then lists the live
 * ones first. Subscribes to nothing and dismisses nothing.
 *
 *   node bin/feed-check.js               every feed not checked yet
 *   node bin/feed-check.js --limit 50    at most 50 this run
 *   node bin/feed-check.js --recheck     check them all again
 *
 * Results are stored as they come, so Ctrl-C and run again carries on.
 */

logger.setLevel('warn')
const args = process.argv.slice(2)
const at = args.indexOf('--limit')
const limit = at === -1 ? Infinity : Number(args[at + 1])
if (Number.isNaN(limit)) {
  console.error('--limit needs a number')
  process.exit(1)
}

let app
try {
  app = await buildApp({ config: Config.load(), projectRoot: Config.projectRoot, env: { ...process.env, AUTO_ENRICH: '0' } })
} catch (error) {
  console.error(error.message)
  process.exit(1)
}

const line = t => `${t.active} posted in the last year, ${t.quiet} quiet, ${t.undated} undated, ${t.failed} failed`
let planned = 0
const totals = await checkSuggestions({
  inbox: app.inbox,
  limit,
  recheck: args.includes('--recheck'),
  onPlan: p => {
    planned = p.feeds
    console.log(`${p.feeds} feeds to check on ${p.sites} sites.`)
  },
  onResult: (s, state, t) => {
    if (t.checked % 50 === 0) console.log(`${t.checked}/${planned}: ${line(t)}`)
  }
})
console.log(`Done: ${totals.checked} checked, ${line(totals)}. See Manage feeds (/news/admin).`)
process.exit(0)
