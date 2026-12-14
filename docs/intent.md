# Intent: why something was saved or written

A proposal (2026-12-14), partly built: the vocabulary, the rule pass and a
trial of the model pass (`docs/commands-gnamgnam.md`). See "Where it's
got to" at the end. DIM knows what things *are*
(summaries, keywords, topics, embeddings); it hardly knows why Danny cared:
the project a link was for, the question it answered, whether it was a
tool to try or something to cite. That is what makes a bookmark useful
later, and what a graph of the material most lacks: almost every edge
today is "similar to".

## Two kinds of statement

- **Aboutness**: what the item is about. Already there: `dim:summary`,
  `dim:keyword`, topics, embeddings. True of the item for anyone.
- **Interest**: why it mattered to Danny, when. True of Danny and the
  item together, and it changes over time. That's what this adds.

Kinds of reason (a SKOS scheme, `dim:intent-kinds`), kept small so a small
model can choose between them and so they can be counted:

| | |
|---|---|
| `forProject` | material for a project (ELFQuake, Postcraft, a book chapter) |
| `toLearn` | understand a subject; tutorial, background |
| `toTry` | a tool, library or technique to try out |
| `toEvaluate` | a candidate being compared with others |
| `reference` | to look something up again (a spec, a datasheet) |
| `toCite` | evidence or an argument to point to in writing |
| `inspiration` | an idea, a design, something to make something like |
| `readLater` | not yet read: no purpose known beyond that |
| `personal` | music, the dog, family, the village: life, not work |

Each is a narrower concept of a W3C Web Annotation motivation
(`oa:bookmarking`, `oa:linking`, `oa:questioning`, …), so the data still
makes sense to annotation tools.

## Signals DIM already has

Counted 2026-12-14. From most to least reliable:

1. **Danny's own words.** `dim:note` (15, nearly all on tasks), link text
   he chose (7,993), and blog posts that say why: "Prompted by my need
   to…", "this is what I need #:farelo for". Posts are the best source of
   *project-level* motivation.
2. **Where it was put.** `dim:context`, the outline path a link sat under
   (8,139 bookmarks). Mostly unhelpful ("Inbox" 3,931, "Saved on Delicious"
   2,101), but 871 distinct paths are telling: "Writing Projects / The Web
   Platform book / Data on the Web / Linked Data" is `forProject` with a
   chapter; "Software Projects / Seki / Seki misc / TODO" is `toTry` for
   Seki; "Reference / Tech / Javascript / …" is `reference`.
3. **What it's attached to.** 6,178 `dim:resource` links (bookmark ↔ task,
   outline node, wiki page), tasks' projects (`dim:partOf`), and
   `#:hashtags` naming projects.
4. **When.** What else was saved, written, committed or done that week:
   the change log, the journal, blog dates, repository history. A link
   saved the day of a post about seismometers is probably for that.
5. **What happened next.** Cited in a post, turned into a task, revisited,
   or never touched again.
6. **The content itself.** A tutorial suggests `toLearn`, a GitHub repo
   `toTry`, a paper `toCite`. Weak alone; useful with the rest.

## As triples

An interest has a kind, an object, a reason, evidence, a confidence and a
source, and can be accepted or rejected, so it's a resource of its own
(an n-ary relation), not one triple:

```turtle
<http://purl.org/stuff/dim/interest/3f9a…> a dim:Interest ;
    dim:interestIn   <http://purl.org/stuff/dim/bookmark/github-com-…> ;
    dim:purpose      dim:intent-forProject ;       # a concept in dim:intent-kinds
    dim:towards      <http://purl.org/stuff/dim/project/t5f37d2885500> ;   # ELFQuake
    dim:reason       "A seismometer design to compare with the jam jar one." ;
    dim:evidence     <http://purl.org/stuff/dim/node/n8d2d…> ;   # the outline node, post or task it rests on
    dim:confidence   0.8 ;
    dim:inferredBy   "rules-v1" ;
    dim:interestStatus "proposed" ;                # proposed | accepted | rejected
    dct:date         "2017-01-14"^^xsd:date ;      # when the interest held, not when it was inferred
    prov:wasGeneratedBy <http://purl.org/stuff/dim/run/intent-2026-12-14> .
```

- **Where:** a derived graph, `graph:alignment/intent` (licence
  personal-data, provenance: the run), apart from what Danny asserted.
  Accepting one writes the plain, asserted triple through `Repository`
  (SHACL-checked, change-logged) into `graph:facet/links`:
  `<bookmark> dim:servesProject <project>` or `dim:purpose`, and marks the
  record `dim:accepted`. Rejected ones stay, so the same guess isn't
  offered again.
- **Rules:** `dim:towards` must be an IRI DIM already has (a project, task,
  topic or post), never one a model made up; `dim:evidence` is required for
  anything a model proposed; `dim:reason` at most ~25 words. In
  `vocabs/shapes.ttl`.
- **Profile:** interests add up to Danny's, over time:
  `<danny> foaf:topic_interest <topic>`, weighted and dated, from accepted
  and confident ones. FOAF's own term, as it happens.
- **Private by default.** Reasons for interest are personal data. The
  derived graph is never in the public Ask's or graph's scope, and is in
  backups like everything else.

## Getting them

Three passes, cheapest and surest first. Each says how it knows.

1. **Rules** (no model, high precision). Outline paths and hashtags that
   name a project or a known area, tasks a bookmark is attached to, the
   project a task belongs to. "Writing Projects / X / …" → `forProject` X;
   "… / TODO" → `toTry`; "Reference / …" → `reference`. A small table of
   path patterns in `config/preferences.js`, project names matched from
   Farelo. Likely to cover one or two thousand bookmarks well.
2. **A model, given evidence and a closed list.** For the rest: the item's
   summary, its link text, its outline path and siblings, what was saved or
   written the same week, and the list of projects with one-line
   descriptions. It returns JSON: `{ purpose, towards (an id from the list,
   or null), reason, evidence (ids from what it was given), confidence }`.
   A closed list makes it a choice, not invention, which a small local
   model does reasonably; anything off the list is dropped. Status
   `proposed`.
3. **Motivation from the writing.** Sentences in posts and project docs
   that state a reason ("I need…", "because…", "prompted by…") become
   `dim:motivation` on the project they're about, with the post as
   evidence. This is project-level "why", and it can be public, being
   from public posts.

Then **review**: a "Why did I save this?" queue in DIM, a few at a time,
each with its evidence shown: accept, edit the reason, change the project,
or reject, one tap each. That also measures the model: if most get
rejected, it isn't worth running.

## What it's for

- **Ask:** "why did I save this?", "what was I collecting for the Web
  Platform book?", "what did I mean to try and never did?". Reasons
  become sources like any other text, cited.
- **The graph:** `serves` edges, item → project, dense and meaningful where
  "similar" is vague. Public only where the reason is public (motivation
  from posts).
- **What next?** (the advisor): `toTry` and `readLater` items for an
  active project are candidates; ones for a project marked done can go.
- **Clearing up:** an Inbox link with no purpose found after all this is a
  good candidate to drop.

## Risks

- **Invented motives.** A model will give a plausible reason for anything
  (as the public Ask adds small opinions of its own). Hence: evidence
  required, a closed list, `proposed` until accepted, shown as "suggested"
  and never presented as what Danny thought.
- **Stale intent.** A reason held in 2008 may not hold now. Interests are
  dated; the profile decays them.
- **Volume.** Thousands of proposals are too many to review. Review only
  the uncertain middle: accept rule-based ones by default (they can be
  rejected later), drop very low-confidence model ones, queue the rest by
  project, active projects first.

## First steps

1. Vocabulary and shapes (`dim:Interest`, the `dim:intent-kinds` scheme,
   `dim:servesProject`), and the derived graph registered.
2. The rule pass over bookmarks; count what it covers and look at 50 of
   them.
3. The model pass on a sample of 50 Inbox and Delicious bookmarks, reviewed
   by Danny: a precision figure before going further.
4. The review queue, then use in Ask, the graph and the advisor.

## Where it's got to (2026-12-14)

- **Vocabulary and shape** in `vocabs/`: `dim:Interest`, `dim:intent-kinds`.
  An interest must name evidence (an IRI, or text such as "tag: to-learn").
  As built, interests have no date (`dct:date`) and no `prov:` run yet;
  `dim:inferredBy` names the method.
- **Rules** (`bin/intent.js`): 943 interests on 831 of 8,299 bookmarks
  (10%): for a project 401 (Seki 192, ELFQuake 82, the Fluent proposal 29,
  Salzburg 23, the Web Platform book 23), to try 178, personal 136,
  reference 123, inspiration 39, to learn 34, to cite 32. Written to
  `graph:alignment/intent`. The other 90% are in the Inbox (3,940), saved on
  Delicious (2,408) or from Instagram (764), whose headings say nothing.
  A finding: Farelo's 42 "someday" projects are mostly to-do lines imported
  from the outline, so the outermost linked project is the one taken.
- **Model trial** (`bin/intent-model.js`, llama.cpp `qwen4`, about a second
  each): 50 of the 4,512 summarised bookmarks the rules missed; all 50
  replies were usable: to learn 12, read later 10, reference 9, personal 7,
  to try 5, to evaluate 4, inspiration 2, to cite 1; a project for only 4.
  The kinds look plausible; the reasons often just restate what the page is
  ("an article about X, saved to read"), the expected weakness. Danny
  marks `data/intent-review.md` (not in git); the share marked right
  decides whether to run it on the rest and write the results.
- **Danny's skim of the trial: good; go ahead** (2026-12-14). The model
  ran over all 4,512 (`--all`, an hour) into `graph:alignment/intent-model`:
  4,508 usable. Personal 1,131 (much of it the Instagram bass and synth
  links), to learn 787, read later 616, reference 595, to try 557,
  inspiration 321, to cite 264, to evaluate 228. 270 name a project,
  most often Transmission (120). With the rules: 5,451 reasons on 5,339
  bookmarks (64%), all waiting for review.
- **Review** at `/gnamgnam/why` and on each bookmark's page; decisions in
  graph:facet/gnamgnam, accepted ones also as `dim:savedFor` and
  `dim:servesProject` on the bookmark (`docs/commands-gnamgnam.md`).
- **Ask** reads a bookmark's accepted reasons and the rules' ones with its
  text (the bookmarks facet's `passage`); unconfirmed model guesses stay out.
- **Pass 3, from posts** (`bin/intent-posts.js`): 788 of about 6,000 posts
  on Danny's own sites have a sentence that gives a reason; the model says
  which kind of writing each is (a record, to explain, thinking aloud, to
  announce, to argue; five more concepts in `dim:intent-kinds`), for which
  project, and why, quoting the sentence. Dated by the post. Accepting one
  writes `dim:writtenFor`. In the same queue (`from=writing`). Run: 784 of
  788 usable; a record 415, thinking aloud 162, to argue 102, to announce 88,
  to explain 17; 160 name a project. All proposed, so Ask doesn't use them
  until accepted.
- **The advisor**: "To hand" for the top suggestion starts with things saved
  for that task's project to try, learn from or look up.
- **Not yet:** "serves" edges in a private graph view, a `prov:` run on
  interests, dates for bookmarks (most have no save date), and a "Why
  written" section on the Archive's post pages (the queue covers them).

