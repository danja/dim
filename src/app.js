import path from 'path'
import SPARQLClient from './common/store/SPARQLClient.js'
import VectorIndex from './common/vectors/VectorIndex.js'
import EmbeddingService from './common/embeddings/EmbeddingService.js'
import SearchService from './common/search/SearchService.js'
import { bookmarkSearchAdapter } from './gnamgnam/BookmarkSearch.js'
import { createFacets } from './facets.js'
import ShapeValidator from './common/store/ShapeValidator.js'
import GraphRegistry from './common/store/GraphRegistry.js'
import ChangeLog from './common/store/ChangeLog.js'
import Repository from './common/store/Repository.js'
import LinkStore from './common/links/LinkStore.js'
import GoalStore from './common/goals/GoalStore.js'
import OutlineStore from './trestle/OutlineStore.js'
import TaskStore from './farelo/TaskStore.js'
import ProjectStore from './farelo/projects/ProjectStore.js'
import SuggestionStore from './farelo/suggest/SuggestionStore.js'
import TodoSuggestions from './farelo/suggest/TodoSuggestions.js'
import CloneStore from './signals/CloneStore.js'
import BlogArchive from './archive/BlogArchive.js'
import WikiStore from './wiki/WikiStore.js'
import NewsStore from './news/NewsStore.js'
import FeedInbox from './news/FeedInbox.js'
import PostStore from './blog/PostStore.js'
import EventStore from './calendar/EventStore.js'
import Advisor from './advisor/Advisor.js'
import AdviceStore from './advisor/AdviceStore.js'
import Poller from './news/Poller.js'
import RollLog from './farelo/RollLog.js'
import { openRelated } from './common/related/openRelated.js'
import { IntentStore } from './common/intent/IntentStore.js'
import { askProviders } from './ask/providers.js'
import { publicSites } from './ask/publicVoice.js'
import CommunityIndex from './common/rag/CommunityIndex.js'
import TopicStore from './common/topics/TopicStore.js'
import HashtagStore from './common/hashtags/HashtagStore.js'
import AutoEnricher from './gnamgnam/AutoEnricher.js'
import { createEnricher, SUMMARISER_CHOICES } from './gnamgnam/enrich/registry.js'
import { ENRICH_CONFIG, ARCHIVE_CONFIG } from '../config/preferences.js'

/**
 * The whole of DIM, assembled: the store client, bookmark search, the write
 * path, every facet's store, the related index and the facets themselves.
 * bin/serve.js serves it; tools that need every facet (bin/related.js) use
 * it too, so there is one place that knows how DIM is put together.
 */
export async function buildApp ({ config, projectRoot, env = process.env }) {
  const client = new SPARQLClient(config.get('storage.endpoint'))
  if (!(await client.isReachable())) throw new Error(`SPARQL endpoint ${config.get('storage.endpoint.query')} is not reachable.`)

  const index = await VectorIndex.open({ dimension: config.get('embedding.dimension'), path: config.get('index.path'), model: config.get('embedding.model') })
  const embeddings = EmbeddingService.fromConfig(config, env)
  const search = new SearchService({ client, index, embeddings, adapter: bookmarkSearchAdapter })
  await search.loadDocuments()
  const related = await openRelated({ config, projectRoot, bookmarks: index, embeddings })

  // The write path: validated writes into facet graphs, a change log, links.
  const registry = new GraphRegistry(client)
  const repository = new Repository({ client, validator: await ShapeValidator.load(), changeLog: new ChangeLog({ client, registry }), registry })
  const links = new LinkStore({ client, repository })

  const outlines = new OutlineStore({ client, repository, links })
  const tasks = new TaskStore({ client, repository, links })
  const projects = new ProjectStore({ client, repository, tasks })
  const clones = new CloneStore({ client, registry })
  const wiki = new WikiStore({ client, repository, links })
  const newsStore = new NewsStore({ client, repository, links })
  const poller = new Poller({ store: newsStore })
  // Feeds found on bookmarked pages, waiting on Manage feeds.
  const inbox = new FeedInbox({ client, news: newsStore })
  const autoEnrich = autoEnricher({ client, search, embeddings, index, env, observers: [inbox.observer()] })
  const posts = new PostStore({ client, repository, links })
  const events = new EventStore({ client, repository })
  const advisor = new Advisor({ tasks, advice: new AdviceStore({ client, repository, links }), links })
  advisor.relatedIndex = related
  // What everything is for: the Goals outline, read as a graph (docs/goals.md).
  const goals = new GoalStore({ client, registry, outlines })
  advisor.projects = projects
  advisor.goals = goals
  const suggestions = new SuggestionStore({ client, repository, tasks, projects, goals })
  advisor.suggestions = suggestions
  const todo = new TodoSuggestions({ client, repository, tasks, projects, clones })
  const rolls = new RollLog({ client, registry })
  // The Archive's collections, read only (src/archive). One not reachable →
  // empty, with the error on its page and /health (not counted), not a failed start.
  const archive = config.get('archive.collections').map(c => new BlogArchive({ ...c, client: new SPARQLClient(c.endpoint), cacheMinutes: ARCHIVE_CONFIG.cacheMinutes }))
  const blog = { store: posts, title: env.BLOG_TITLE || 'Blog', author: env.BLOG_AUTHOR || 'owner' }
  // Why bookmarks were saved (docs/intent.md), with Danny's decisions.
  const intent = new IntentStore({ client, repository })
  advisor.intent = intent
  const facets = createFacets({ search, autoEnrich, intent, outlines, tasks, rolls, wiki, news: { store: newsStore, poller, inbox }, blog, calendar: events, client, advisor, projects, clones, goals, suggestions, todo, archive, ask: { providers: askProviders(env), publicSites: publicSites(config.get('archive.collections')) } })

  const communities = await CommunityIndex.open(path.join(path.dirname(path.resolve(projectRoot, config.get('index.path'))), 'communities.json'))
  const topics = new TopicStore({ client })
  const hashtags = new HashtagStore({ client })
  return { client, index, embeddings, search, autoEnrich, intent, related, topics, communities, hashtags, registry, repository, links, goals, suggestions, stores: { outlines, tasks, projects, clones, archive, wiki, news: newsStore, posts, events, rolls }, inbox, poller, advisor, facets }
}

/**
 * Bookmarks saved in DIM are fetched, summarised and embedded as they are
 * saved. AUTO_ENRICH=0 turns it off; ENRICH_SUMMARISER picks the summariser
 * (ollama | llamacpp | remote | extractive; default ENRICH_CONFIG.summariser). The
 * offline summarisers answer whenever an LLM can't.
 */
function autoEnricher ({ client, search, embeddings, index, env, observers = [] }) {
  if (/^(0|false|no|off)$/i.test(env.AUTO_ENRICH ?? '')) return null
  const summariser = env.ENRICH_SUMMARISER || ENRICH_CONFIG.summariser
  if (!SUMMARISER_CHOICES.includes(summariser)) throw new Error(`ENRICH_SUMMARISER must be ${SUMMARISER_CHOICES.join(' | ')}, got ${JSON.stringify(summariser)}`)
  return new AutoEnricher({ createEnricher: () => createEnricher(client, { summariser, env, observers }), search, embeddings, index })
}

export default buildApp
