---
layout: page
title: DIM
permalink: /
---

DIM is Danny's Information Manager. It's one web app for the stuff I keep: bookmarks, outlines, tasks, a wiki, news feeds, a blog, appointments, and an archive of old writing. Everything lives in one SPARQL store, so a task can link to a bookmark, a wiki page can mention an outline item, and search finds all of them at once.

The idea behind it is simple enough. I have a todo list. Each item should have the resources it needs a click away, and the system should help me decide what to do next. The rest grew out of that.

It runs on my own machine, on `localhost:4110`, and on my phone through a private https proxy. It's built for one person. You could run your own copy, but it has my habits baked in, so expect to bend it.

This manual is short on purpose. The detailed references are in the repo's [`docs/`](https://github.com/danja/dim/tree/main/docs) folder, one page per tab.

- [Setting it up](setup.html)
- [The tabs](tabs.html)
- [Finding things](finding.html)
- [On the phone](phone.html)
- [Tools, agents and backups](tools.html)

## Under the hood

Vanilla HTML, CSS and ES modules on Node, no framework and no build step. The pages work without JavaScript, which only adds niceties. Data is RDF in [Apache Jena Fuseki](https://jena.apache.org/documentation/fuseki2/), one named graph per tab, checked against SHACL shapes. Text content is Markdown. Search mixes plain word matching with embeddings in a FAISS index, made by [Ollama](https://ollama.com) or llama.cpp running locally.

The code is at [github.com/danja/dim](https://github.com/danja/dim).
