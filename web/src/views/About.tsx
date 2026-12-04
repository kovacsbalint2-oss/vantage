/** What’s new and Help. */
const NEWS: [string, string[]][] = [
  [
    '0.1.0 — accounts and the first release',
    [
      'Optional accounts mode: everyone signs in with e-mail and password; admins create accounts with roles, reset passwords and disable accounts.',
      'Docker image and release notes for every tagged version.',
    ],
  ],
  [
    'Phase 6 — Jira, both ways',
    [
      'Sync with Jira Cloud on demand or every few minutes: status comes from Jira, prerequisites become “Blocks” links.',
      'A title changed on one side wins; changed on both sides, nothing is overwritten — an admin keeps one of them, on the item or under Admin.',
    ],
  ],
  [
    'Phase 5 — your data, your exports',
    [
      'Download the whole workspace as JSON, and import such a file after a check; a snapshot is taken first, so an import can be undone.',
      'Export one concept or all concepts as a read-only HTML page with mockups, schedule, dependencies and the one-pager.',
    ],
  ],
  [
    'Phase 4 — external dependencies, mockups, one-pagers',
    [
      'External dependencies with exposure set by a person (with a reason), timing-conflict check, CSV, and a flag on affected roadmap items.',
      'Mockup generator for service elements, following an attached design system (JSON, Markdown, text or CSS variables).',
      'One-pager drafted from the concept or with AI, with workspace box titles; printable.',
      '✦ New concept from a text, and ✦ capabilities derived from a strategic goal.',
      'Agent spec: a Markdown brief per capability for coding agents.',
      'Off-strategy items can be kept by decision, with a recorded reason.',
    ],
  ],
  [
    'Phase 3 — AI, PI scope, exports',
    [
      '✦ Capability writer, split, legal assessment and per-field change on roadmap items; AI content stays marked until a person reviews it.',
      '✦ Decision preparation, and roadmap update proposals after a decision is recorded.',
      'PI input scope: draft from the roadmap or with AI, edit, export to Confluence, Word or PDF.',
      'AI guidelines with team feedback, and “Improve from feedback”.',
      'Marketable moments, dependency finder, Jira export and import, executive HTML export behind an integrity check.',
    ],
  ],
  [
    'Phase 2 — concepts and decisions',
    [
      'Concept pages with six tabs, deliverables bound to roadmap items, versions.',
      'Decisions with due quarter, priority, preparation and delay scenarios.',
      'Dependency map, proposals with undo.',
    ],
  ],
  [
    'Phase 1 — the roadmap',
    [
      'Delivery grid with drag and drop, reasons and impact on every move.',
      'Change feed, field-level merge, log, trash and snapshots.',
    ],
  ],
];
export function WhatsNewView() {
  return (
    <section className="view prose">
      <h1>What’s new</h1>
      {NEWS.map(([h, l]) => (
        <section key={h}>
          <h2>{h}</h2>
          <ul>
            {l.map(x => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}
export function HelpView() {
  return (
    <section className="view prose">
      <h1>Help</h1>
      <h2>Roles</h2>
      <p>
        Everyone can read. Editors write after giving their name. Admins approve proposals, run AI features, take
        snapshots and export.
      </p>
      <h2>Moving work</h2>
      <p>
        Drag an item to another quarter. Vantage asks for the reason and shows what else moves with it: dependents and
        paired moments.
      </p>
      <h2>Conflicts</h2>
      <p>
        Two people can edit the same record. Changes to different fields merge; if you both changed the same field, you
        choose which value stays.
      </p>
      <h2>AI</h2>
      <p>
        AI never changes data on its own. Every answer is a proposal you review; accepted AI text stays marked until
        someone marks it reviewed or discards it. Green legal status is never suggested. When you reject an answer, tell
        the AI why — it learns from the feedback.
      </p>
      <h2>Keyboard</h2>
      <p>
        <kbd>/</kbd> opens search. <kbd>Esc</kbd> closes a panel or dialog.
      </p>
      <h2>Safety</h2>
      <p>
        Deleted records go to the trash and can be restored. A snapshot is taken every day and before every restore.
      </p>
    </section>
  );
}
