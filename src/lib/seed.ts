// Seed the vault with starter content that mirrors the Obsidian Sandbox
// shown in the screenshots, plus LLM-Wiki / Memory-Tier3 style notes.

import { db } from './db'
import { syncNoteToDisk } from './vault'

const GUIDES = [
  {
    title: 'Start here',
    content: `# Start here

Welcome to your **Obsidian Sandbox** — a safe place to play with the app.

This vault demonstrates an [[Obsidian]] clone built with Next.js, plus an integrated [[LLM-Wiki]] that can compile sources into evergreen notes.

> [!tip] Tip
> Press \`Ctrl + P\` (or \`Cmd + P\`) to open the [[Command Palette]].

## What you can do
- Take notes in [[Markdown]]
- Link notes together with [[wiki links]]
- Visualise connections in [[Graph view]]
- Ingest a URL into the [[LLM-Wiki]] and watch it compile a note
- Browse the [[Command Palette]] for every action

Next: read [[Plugins make Obsidian special for you]].
`,
  },
  {
    title: 'Create a vault',
    content: `# Create a vault

A **vault** is just a local folder of [[Markdown]] files. That is the whole magic of [[Obsidian]] — your data stays plain text, on your machine, forever.

## Steps
1. Pick a folder on disk
2. Open it as a vault
3. Start writing notes

See [[Vault is just a local folder]] and [[Get started with Obsidian]].
`,
  },
  {
    title: 'Create your first note',
    content: `# Create your first note

A note is one [[Markdown]] file. Create one with:

- \`Ctrl + N\` — new note in the current folder
- The **+** button in the title bar
- The [[Command Palette]] → "Create new note"

Name it, write a heading, and start linking with [[wiki links]].
`,
  },
  {
    title: 'Get started with Obsidian',
    content: `# Get started with Obsidian

[[Obsidian]] is a local knowledge base built on plain-text [[Markdown]] files.

## Core ideas
- **Local-first** — your notes are files, not a database row
- **Linked, not hierarchical** — connect anything with [[wiki links]]
- **Extensible** — see [[Plugins make Obsidian special for you]]
- **Visual** — explore the [[Graph view]]

## Beginner trail
1. [[Create a vault]]
2. [[Create your first note]]
3. [[Format your notes]]
4. [[Link notes]]

Vaults are [[Vault is just a local folder|just folders]].
`,
  },
  {
    title: 'Link notes',
    content: `# Link notes

Links are the heart of [[Obsidian]].

## How
- Write \`[[Note Title]]\` anywhere
- Use \`[[Note Title|alias]]\` to display different text
- Hover a link to preview, click to open

Links create [[Backlinks]] automatically. The [[Graph view]] visualises them.

Try linking to [[Format your notes]] or [[Plugins make Obsidian special for you]].
`,
  },
  {
    title: 'Vault is just a local folder',
    content: `# Vault is just a local folder

> Your data is a folder of [[Markdown]] files. Nothing more.

That means:
- Open it in any text editor
- Sync with Dropbox, git, Syncthing…
- No lock-in. Ever.

This clone stores notes in a database but renders them as Markdown the same way.
`,
  },
]

const FORMATTING = [
  {
    title: 'Format your notes',
    content: `# Format your notes

[[Obsidian]] supports the full [[Markdown]] vocabulary plus a few extensions.

## Sections
- [[Heading]]
- [[Emphasis]]
- [[Lists]]
- [[Task]]
- [[Table]]
- [[Code block]]
- [[Inline code]]
- [[Blockquote]]
- [[Callout]]
- [[Highlighting]]
- [[Horizontal divider]]
- [[Math]]
- [[Footnote]]
- [[Strikethrough]]
- [[Images]]
- [[Internal link]]
- [[Diagram]]
- [[Embeds]]
- [[Comment]]
`,
  },
  { title: 'Heading', content: `# Heading\n\nUse \`#\` to \`######\` for H1–H6.\n\n## This is H2\n### This is H3` },
  {
    title: 'Emphasis',
    content: `# Emphasis\n\n**bold**, *italics*, ==highlight==, ~~strikethrough~~.\n\nSee [[Strikethrough]] and [[Highlighting]].`,
  },
  {
    title: 'Lists',
    content: `# Lists\n\n- bullet\n  - nested\n- another\n\n1. ordered\n2. items\n\n- [ ] task\n- [x] done\n\nSee [[Task]].`,
  },
  {
    title: 'Task',
    content: `# Task\n\n- [ ] Open the [[Command Palette]]\n- [ ] Read [[Plugins make Obsidian special for you]]\n- [x] Create a vault`,
  },
  {
    title: 'Table',
    content: `# Table\n\n| Feature      | Status |\n| ------------ | ------ |\n| Editor       | ✅      |\n| Graph view   | ✅      |\n| LLM Wiki     | ✅      |`,
  },
  {
    title: 'Code block',
    content: `# Code block\n\n\`\`\`ts\nfunction hello(name: string) {\n  return \`Hello, \${name}!\`\n}\n\`\`\``,
  },
  {
    title: 'Inline code',
    content: `# Inline code\n\nUse backticks: \`Ctrl + P\` opens the [[Command Palette]].`,
  },
  {
    title: 'Blockquote',
    content: `# Blockquote\n\n> "The mind is for ideas the way the tongue is for tasting." — [[Obsidian]] handbook`,
  },
  {
    title: 'Callout',
    content: `# Callout\n\n> [!note] Callout\n> A coloured block used to highlight advice.\n\n> [!warning] Warning\n> Read [[Link notes]] first.`,
  },
  {
    title: 'Highlighting',
    content: `# Highlighting\n\nUse ==double equals== to ==mark text==.`,
  },
  {
    title: 'Horizontal divider',
    content: `# Horizontal divider\n\nUse \`---\` on its own line.\n\n---\n\nEnd of section.`,
  },
  {
    title: 'Math',
    content: `# Math\n\nEuler: e^{i\\pi} + 1 = 0  (rendered when MathJax enabled)`,
  },
  {
    title: 'Footnote',
    content: `# Footnote\n\nObsidian supports footnotes[^1].\n\n[^1]: Like this.`,
  },
  {
    title: 'Strikethrough',
    content: `# Strikethrough\n\n~~deleted~~ using double tildes.`,
  },
  {
    title: 'Images',
    content: `# Images\n\n\`![[image.png]]\` embeds an image attachment.`,
  },
  {
    title: 'Internal link',
    content: `# Internal link\n\n\`[[Note Title]]\` links to another note. See [[Link notes]].`,
  },
  {
    title: 'Diagram',
    content: `# Diagram\n\nMermaid blocks render flowcharts when enabled.`,
  },
  { title: 'Embeds', content: `# Embeds\n\n\`![[Note Title]]\` embeds one note inside another.` },
  { title: 'Comment', content: `# Comment\n\n\`%%hidden%%\` text is invisible in reading view.` },
  {
    title: 'Strikethrough',
    content: `# Strikethrough\n\n~~this is struck~~.`,
  },
]

const SANDBOX = [
  {
    title: 'Plugins make Obsidian special for you',
    content: `# Plugins make Obsidian special for you

There are two types of plugins in [[Obsidian]]: **core plugins** and **community plugins**.

## Modular core plugins

Core plugins give Obsidian its basic modularity. Each one can be toggled on or off independently without affecting anything else. They ship built-in and are curated by the Obsidian team.

## Wild community plugins

Community plugins are what make Obsidian truly wild. Anyone with web development skills can build one. There are thousands of them in the [[community store]] — from kanban boards to Excalidraw, from Dataview to AI assistants.

> [!quote] Big shoutout
> To every plugin developer who has donated their time to extend this little app into a workshop.

See the [[Community Plugins]] directory online. Read [[Get started with Obsidian]] next.
`,
  },
  {
    title: 'What is this place?',
    content: `# What is this place?

This is an **Obsidian Sandbox** — a demo vault so you can try the app without committing to a real vault.

## What's inside
- [[Start here]] — orientation
- [[Guides]] — beginner trail
- [[Format your notes]] — markdown reference
- [[Plugins make Obsidian special for you]]

When you're ready, [[Create a vault]] of your own.
`,
  },
]

const LLM_WIKI = [
  {
    title: 'LLM-Wiki Demo',
    content: `# LLM-Wiki Demo

A demo note showing how the LLM Wiki compiles sources into linked evergreen notes.

## Commands
- **ingest <url>** — read a source and compile a note
- **query <question>** — answer from the vault with citations
- **audit** — find orphan notes and suggest links

#llm-wiki #demo
`,
  },
  {
    title: 'Vault Search Demo',
    content: `# Vault Search Demo

Vault search combines keyword and semantic retrieval over your notes. Every answer cites the source spans it used.

#vault-search #demo
`,
  },
]

export async function seedVault() {
  const count = await db.note.count()
  if (count > 0) return false

  // root folders
  const guidesFolder = await db.folder.create({ data: { name: 'Guides', order: 0 } })
  const fmtFolder = await db.folder.create({ data: { name: 'Formatting', order: 1 } })
  const wikiFolder = await db.folder.create({ data: { name: 'LLM-Wiki', order: 2 } })
  await db.folder.create({ data: { name: 'Adventurer', order: 3 } })

  let order = 0
  for (const g of GUIDES) {
    await db.note.create({
      data: { title: g.title, content: g.content, folderId: guidesFolder.id, order: order++ },
    })
  }
  order = 0
  for (const f of FORMATTING) {
    await db.note.create({
      data: { title: f.title, content: f.content, folderId: fmtFolder.id, order: order++ },
    })
  }
  order = 0
  for (const w of LLM_WIKI) {
    await db.note.create({
      data: {
        title: w.title,
        content: w.content,
        folderId: wikiFolder.id,
        order: order++,
        tags: 'llm-wiki',
      },
    })
  }
  // sandbox root notes
  order = 0
  for (const s of SANDBOX) {
    await db.note.create({
      data: {
        title: s.title,
        content: s.content,
        order: order++,
        pinned: s.title === 'Start here',
      },
    })
  }

  // bookmarks
  await db.bookmark.create({ data: { title: 'Start here', path: 'Start here', order: 0 } })
  await db.bookmark.create({ data: { title: 'LLM-Wiki', path: 'LLM-Wiki', order: 1 } })
  await db.bookmark.create({ data: { title: 'Plugins make Obsidian special for you', path: 'Plugins make Obsidian special for you', order: 2 } })

  // settings
  await db.setting.create({ data: { key: 'theme', value: 'obsidian-dark' } })
  await db.setting.create({ data: { key: 'accent', value: '#7c3aed' } })
  await db.setting.create({ data: { key: 'editor', value: 'reading' } })

  return true
}


// Seed the App registry for Pattern A (shell routes multiple apps).
// Apps live as standalone HTML under /apps/* and are embedded as iframe panes.
const APPS = [
  {
    name: 'LLM Wiki',
    icon: '✨',
    url: '/apps/wiki/index.html',
    category: 'knowledge',
    description: 'Karpathy-style second brain: ingest sources, query the vault, audit orphans.',
  },
  {
    name: 'Echo Bridge',
    icon: '🔗',
    url: '/apps/echo/index.html',
    category: 'developer',
    description: 'Test the postMessage bridge between this app and the Obsidian shell.',
  },
  {
    name: 'Whiteboard',
    icon: '🎨',
    url: '/apps/whiteboard/index.html',
    category: 'creative',
    description: 'A simple canvas you can sketch on. Demonstrates an independent app.',
  },
  {
    name: 'Example External',
    icon: '🌐',
    url: 'https://example.com',
    category: 'external',
    description: 'A placeholder external site to show cross-origin embedding works.',
  },
]

export async function seedApps() {
  const count = await db.app.count()
  if (count > 0) return false
  let order = 1
  for (const a of APPS) {
    await db.app.create({
      data: { ...a, order: order++ },
    })
  }
  return true
}


// ---------------------------------------------------------------------------
// Phase 4 (blueprint v1.2 §9.6): templates seed additions — the "existing
// templates engine" is the Template: note convention at vault root (the four
// imported Obsidian sample templates). The study guide and meeting report
// templates extend it, idempotently (checked by title, so an existing vault
// gains them on the next GET /api/notes without touching anything else).
// ---------------------------------------------------------------------------

const GENERATOR_TEMPLATES = [
  {
    title: 'Template: Study Guide',
    content: `---
title: "Template: Study Guide"
icon: 📚
description: Turn a source into a structured study guide with review questions.
---
# {{title}}

**Source:** [[{{source}}]]
**Date:** {{date}}

## Overview

-

## Key concepts

| Concept | Definition | Why it matters |
| --- | --- | --- |
|  |  |  |

## Section summaries

### {{section}}

-

## Review questions

1. 
2. 
3. 

## Self-check

- [ ] I can explain every key concept without looking at the source
- [ ] I answered all the review questions from memory
`,
  },
  {
    title: 'Template: Meeting Report',
    content: `---
title: "Template: Meeting Report"
icon: 🧾
description: Write up what a meeting decided and who owns what happens next.
---
# {{title}}

**Date:** {{date}}
**Attendees:** {{attendees}}
**Working notes:** [[{{meeting}}]]

## Decisions

| Decision | Owner | Due |
| --- | --- | --- |
|  |  |  |

## Discussion summary

-

## Action items

- [ ] 

## Follow-ups

- 
`,
  },
]

export async function seedGeneratorTemplates() {
  let created = 0
  for (const t of GENERATOR_TEMPLATES) {
    const existing = await db.note.findFirst({ where: { title: t.title }, select: { id: true } })
    if (existing) continue
    const note = await db.note.create({
      data: {
        title: t.title,
        content: t.content,
        type: 'markdown',
        tags: '',
        order: Date.now(),
      },
    })
    // Phase 1: the template is part of the local-first vault — mirror it now
    await syncNoteToDisk(note.id).catch(() => undefined)
    created += 1
  }
  return created
}

