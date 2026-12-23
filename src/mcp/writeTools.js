import { STATES } from '../farelo/tasks.js'
import { slugForTitle } from '../wiki/rdf.js'
import { dim } from './request.js'
import { wasCut } from './cut.js'

/**
 * One tool per common change, beside dim_write, which reaches every form. An
 * agent's user can then allow "add a task" without also allowing "publish a
 * post". Each goes through the same route as its form, and passes on only the
 * fields it names. The answer is one line, as it stays in the agent's context.
 */

const adds = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }

const TASK = /^(?:\/farelo\/task\/)?(t[a-f0-9]+)$/

/** A task's id, from the id or from the link that every listing gives. */
function taskId (value, name) {
  const id = String(value ?? '').match(TASK)?.[1]
  if (!id) throw new Error(`${name} must be a task id or its /farelo/task/… path`)
  return id
}

function needText (value, name) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} is needed`)
  return value
}

const given = (args, names) => Object.fromEntries(names.filter(n => args[n] !== undefined).map(n => [n, args[n]]))

/** POST, and say what happened in a line; a refusal is passed on whole. */
async function post (ctx, path, body, say) {
  const res = await dim(ctx, 'POST', path, { body })
  return res.status < 400 ? { ...res, type: 'text/plain', body: say(JSON.parse(res.body)) } : res
}

const task = { type: 'string', description: 'Task id or /farelo/task/… path' }

export const WRITE_TOOLS = [
  {
    name: 'dim_add_task',
    description: 'Add a task to DIM.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        note: { type: 'string', description: 'Markdown' },
        project: { type: 'string', description: 'Its project: id or /farelo/task/… path' },
        priority: { type: 'integer', minimum: 1, maximum: 5, description: '1 is highest; default 3' },
        due: { type: 'string', description: 'YYYY-MM-DD' },
        tags: { type: 'string', description: 'Comma-separated' }
      },
      required: ['title']
    },
    annotations: adds,
    run: (ctx, args) => post(ctx, '/farelo/tasks', {
      title: needText(args.title, 'title'),
      ...given(args, ['note', 'priority', 'due', 'tags']),
      ...(args.project === undefined ? {} : { project: taskId(args.project, 'project') })
    }, ({ task: t }) => `Added: ${t.title} /farelo/task/${t.id}`)
  },
  {
    name: 'dim_move_task',
    description: 'Change the status of a task in DIM.',
    inputSchema: { type: 'object', properties: { task, status: { type: 'string', enum: [...STATES] } }, required: ['task', 'status'] },
    annotations: { ...adds, idempotentHint: true },
    run: (ctx, args) => post(ctx, `/farelo/task/${taskId(args.task, 'task')}/move`, { status: needText(args.status, 'status') },
      ({ task: t }) => `Now ${t.status}: ${t.title} /farelo/task/${t.id}`)
  },
  {
    name: 'dim_save_note',
    description: 'Create a wiki page in DIM, or replace the text of one. To change a page, read all of it with dim_get first and give its slug and revision; the save is refused if it has changed since.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        content: { type: 'string', description: 'The whole page in Markdown, without its title' },
        slug: { type: 'string', description: 'The page to change; leave out for a new one' },
        revision: { type: 'integer', minimum: 1, description: 'The revision you read' },
        tags: { type: 'string', description: 'Comma-separated' }
      },
      required: ['title', 'content']
    },
    annotations: adds,
    run: (ctx, args) => {
      const title = needText(args.title, 'title')
      if ((args.slug === undefined) !== (args.revision === undefined)) throw new Error('To change a page give both slug and revision; for a new page give neither')
      if (wasCut(needText(args.content, 'content'))) throw new Error('That is a page that was cut short, and saving it would lose the rest: read on with from first, and leave out the cut note')
      const slug = args.slug ?? slugForTitle(title)
      if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new Error('slug must be the last part of a /wiki/page/… path')
      return post(ctx, `/wiki/page/${slug}`, { title, content: args.content, base: args.revision ?? 0, ...given(args, ['tags']) },
        ({ slug: s, revision }) => `Saved: ${title} (revision ${revision}) /wiki/page/${s}`)
    }
  }
]
