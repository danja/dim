import { createGnamgnamFacet } from './gnamgnam/index.js'
import { createTrestleFacet } from './trestle/index.js'
import { createFareloFacet } from './farelo/index.js'
import { createWikiFacet } from './wiki/index.js'
import { createNewsFacet } from './news/index.js'
import { createBlogFacet } from './blog/index.js'
import { createCalendarFacet } from './calendar/index.js'
import { createArchiveFacet } from './archive/index.js'
import { createAskFacet } from './ask/index.js'
import { createSquirtFacet } from './squirt/index.js'
import { stubFacet } from './common/facets/stubFacet.js'

/**
 * Every facet, in tab order. Explicit on purpose: this list is the whole
 * answer to "what does the app serve?". Stubs are replaced by real facet
 * modules as their phase in docs/plan-detail.md lands.
 */
/**
 * outlines / tasks: an OutlineStore and TaskStore (need the store); without
 * them Trestle and Farelo are stubs. rolls: the dice-roll log. wiki: a
 * WikiStore (likewise). news: { store, poller } (likewise). blog:
 * { store, title, author } (likewise). calendar: an EventStore (likewise). client: the SPARQL client, for
 * Squirt's timeline and bookmark capture. advisor: the "What next?" Advisor
 * (shown in Farelo and on Squirt). projects / clones: a ProjectStore and
 * CloneStore for Farelo's projects pages (optional). goals: a GoalStore, suggestions: a SuggestionStore, todo: a TodoSuggestions (optional).
 * archive: a list of BlogArchive
 * collections (src/archive); without any there's no Archive tab. autoEnrich: fetches, summarises and
 * embeds bookmarks saved in DIM (src/gnamgnam/AutoEnricher.js).
 */
export function createFacets ({ search, autoEnrich = null, intent = null, outlines = null, tasks = null, rolls = null, wiki = null, news = null, blog = null, calendar = null, client = null, advisor = null, projects = null, clones = null, goals = null, suggestions = null, todo = null, archive = null, ask = {} }) {
  return [
    createGnamgnamFacet({ search, autoEnrich, intent }),
    outlines
      ? createTrestleFacet({ store: outlines })
      : stubFacet({ id: 'trestle', label: 'Trestle', phase: 5, description: 'Outliner: the Workflowy outline, editable, with every link one click away.' }),
    tasks
      ? createFareloFacet({ store: tasks, rolls, advisor, projects, clones, goals, suggestions, todo })
      : stubFacet({ id: 'farelo', label: 'Farelo', phase: 6, description: 'Kanban board with Getting Things Diced: pick the next task by a priority-weighted dice roll.' }),
    wiki
      ? createWikiFacet({ store: wiki })
      : stubFacet({ id: 'wiki', label: 'Wiki', phase: 7, description: 'Markdown wiki pages, linked to everything else.' }),
    news
      ? createNewsFacet({ ...news, tasks })
      : stubFacet({ id: 'news', label: 'News', phase: 8, description: 'Newsmonitor: RSS/Atom reader; save items as bookmarks or tasks.' }),
    blog
      ? createBlogFacet({ ...blog, wiki, outlines })
      : stubFacet({ id: 'blog', label: 'Blog', phase: 9, description: 'Blog engine: publish wiki pages and outline nodes as posts.' }),
    calendar
      ? createCalendarFacet({ store: calendar })
      : stubFacet({ id: 'calendar', label: 'Calendar', phase: 14, description: 'Calendar: appointments to remember, by day.' }),
    ...(archive?.length ? [createArchiveFacet({ collections: archive })] : []),
    createAskFacet(ask),
    createSquirtFacet({ client, tasks, wiki, outlines, advisor })
  ]
}

export default createFacets
