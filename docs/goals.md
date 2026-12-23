# Goals: what helps what

"What next?" ranks tasks partly by what they are for. That comes from a graph
of goals, using the [Project Vocabulary](https://hyperdata.it/xmlns/project/)
(`prj:`, `http://purl.org/stuff/project/`) with `prj:helps` as its main term.

## The outline

The goals are an ordinary Trestle outline with the slug `goals`
(`GOALS_CONFIG.outline` in `config/preferences.js`). Without one, nothing here
applies and tasks rank as before.

- **Each item helps the item it sits under.** The top items are ends in themselves.
- **An item that starts with a link stands for what it links to**:
  `[Synth](/farelo/task/t1b2)`, `[[task/t1b2]]` or `[[Synth]]`. Text after the
  link is only a remark.
- **List a thing in several places** if it helps several things. That is how the
  hierarchy is cross-linked.
- **Strength:** `#greatly` or `#slightly` on an item. Without either it's normal.

```markdown
- Being well
  - Fun
    - Music
      - [Synth](/farelo/task/t1b2) #greatly
    - Code
      - [Synth](/farelo/task/t1b2)
      - [Parser](/farelo/task/t3c4)
```

A project's page lists what it **Helps**.

## Utility

The top items are worth 1. Along each edge, worth passes down times the edge's
weight (`GOALS_CONFIG`):

| Edge | Weight |
|---|---|
| `#greatly` / normal / `#slightly` | 0.95 / 0.8 / 0.4 |
| a task → its project | 1 |
| a task → an unfinished task that waits on it | 0.95 |

Several routes add up as `1 - (1 - a)(1 - b)`, so a second route always counts and
the total stays under 1. Loops settle. The result is the **Helps your goals**
reason in "What next?", with the strongest route as its text.

`dim:dependsOn` is still the hard relation: it blocks. `prj:helps` never does.

## As RDF

`graph:alignment/goals` (personal data) is derived from the outline and replaced
when the outline's items change, and at server start:

```turtle
<…/dim/task/t1b2> prj:helps <…/dim/node/n9> ; dim:helpsGreatly <…/dim/node/n9> .
<…/dim/node/n9> a prj:Goal .
```

`dim:helpsGreatly` and `dim:helpsSlightly` are subproperties of `prj:helps`, and
always written beside it, because the store doesn't infer.

## Privacy

Goals are in no public Ask scope. "Ask an LLM to talk it through" sends only
"helps my goals" and its points, never the route. Every DIM account can read the
outline, like any other.

Code: `src/common/goals/` (`outlineGoals.js` reads the outline, `utility.js` is
the arithmetic, `GoalStore.js` ties them to the stores).
