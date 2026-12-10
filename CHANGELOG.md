# Changelog

All notable changes to Vantage. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- New workspace design: inset canvas with navigation, search and create in the frame; Inter; status shown as progress glyphs; floating item sheet with property rows and section jumps; segmented tabs and filter chips; violet for AI, pink only for now and focus. See docs/usability-2026-12.md.

### Added

- PI goals: goals per planning interval (a roadmap quarter) with priority, key results and the roadmap items that deliver them; progress from those items, items not linked to a goal, closing with the outcome, drafting from the roadmap, Confluence/Word/PDF export. An item serves one goal per PI (enforced on the server).
- Navigation grouped into Strategy, Program increment and Admin.
- Shortcuts: `⌘K`/`Ctrl+K` search, `N` new item.
- Browser sandbox (`npm run build:demo -w web`): the whole app on sample data, with the server running in the page; AI and Jira off.

## [0.1.0] — 2026-12-03

First public release.

### Roadmap and strategy
- Strategy (vision, goals with measures, principles, non-goals) as the source every view and AI call reads from; off-strategy items need a recorded reason.
- Delivery grid with drag and drop; every move asks for a reason and shows the impact on dependents and paired marketable moments. Strategic, discovery and service-timeline views.
- Capability specifications, legal readiness, prerequisites, splitting, agent spec export (Markdown brief for coding agents).

### Concepts, decisions, dependencies
- Service concepts with summary, KPIs, proposed solution, deliverables bound to roadmap items (periods computed), questions, versions; one-pager (rules or AI); mockups that follow an attached design system; HTML export.
- Decisions with a deadline counted back from the roadmap, priority, preparation, recording, delay scenarios and roadmap update proposals.
- Concept dependency map, item dependencies, external dependencies with exposure set by a person and timing-conflict checks.

### AI (optional, server-side)
- Anthropic or any OpenAI-compatible endpoint; a mock provider and scripted replies for demos and tests.
- Capability writer, splitter, legal assessment (never green), per-field change, decision preparation, PI input scope, marketable moments, dependency finder, concept from a text, capabilities from a goal.
- AI output is always a proposal, stays marked until reviewed, and rejected answers feed back into the feature's guideline.

### Collaboration and data
- Change feed with field-level three-way merge; log with author and reason; trash; daily, manual and pre-restore snapshots.
- Two sign-in modes: open (name + admin password) and accounts (e-mail and password per person, roles reader/editor/admin).
- Workspace JSON export and checked import (snapshot first); executive HTML export behind an integrity check.
- Jira Cloud: export a quarter, prerequisites as “Blocks” links, two-way sync with three-way title merge and conflicts a person resolves, optional automatic sync.
