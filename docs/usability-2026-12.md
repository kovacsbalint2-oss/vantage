# Usability review — December 2026

**Method.** Heuristic review (Nielsen's ten heuristics) and five daily tasks walked through in the browser sandbox at 1440×900 and 390×844, light and dark:

1. Find an item and check its status.
2. Move it a quarter later.
3. Fill in its specification.
4. Record a decision that holds it up.
5. See what changed.

The review was done by the maintainers, not with outside participants. Treat it as an expert review, and test with real users next.

## Findings

| #   | Severity | Where            | Finding                                                                                                                                                          | Change                                                                                                                                                                                |
| --- | -------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | High     | Everywhere       | Black 1.5–2 px rules, black top bar and black "done" cards make every screen loud. Nothing recedes, so nothing stands out. Tiring for all-day use.               | Calm workspace palette: hairline borders, a light top bar, a soft app background with white panels. Ink is kept for text and primary actions, neon for focus, "now" and AI.            |
| 2   | High     | Roadmap          | Status is only readable as words. A done item is a black block, louder than active work.                                                                          | One status colour system: a dot in the status chip and a coloured left edge on every card. Done items fade instead of shouting. Blocked items are red.                                |
| 3   | High     | Item drawer      | The drawer is about 2,450 px of form with no orientation. It covers the roadmap, and you cannot see which card you opened.                                        | Sticky header with jump links to each section. The page makes room for the drawer on screens 1280 px and wider. The open card is highlighted on the board.                            |
| 4   | Medium   | Navigation       | 14 links in two unlabelled groups. Utilities (help, what's new, log out) sit at the same level as daily screens.                                                 | Three labelled groups: Plan, Track and Workspace. Compact rows, with the current page raised as a panel.                                                                               |
| 5   | Medium   | Roadmap header   | Title, tabs, a large count strip and the filter take about 280 px before the first card.                                                                          | Smaller title. Status counts are compact filter chips. The grid starts higher and sits in its own panel.                                                                               |
| 6   | Medium   | Efficiency       | Only `/` was a shortcut, and it was not discoverable.                                                                                                             | `⌘K` or `Ctrl+K` opens search. `N` creates an item, and the shortcut is shown on the button.                                                                                          |
| 7   | Medium   | Decisions        | Decision cards have heavy borders and black "High" badges, so every decision looks urgent.                                                                        | Light cards. Priority is shown as a chip, with high in red. Only late decisions get a red edge.                                                                                        |
| 8   | Low      | Mobile           | The top bar overflowed at 390 px.                                                                                                                                 | Search moves to its own row and the account name is hidden. No horizontal overflow.                                                                                                    |
| 9   | Low      | Sandbox          | The sandbox banner took a full-width row and pushed the drawer under the top bar.                                                                                 | It is now a small floating note that can be closed.                                                                                                                                    |

## Still open

- **Drawer form length.** Optional spec fields could collapse until used. Needs a decision on what counts as "required".
- **Lane column width.** The lane column is 180 px on phones. It could narrow or collapse there.
- **"Done" items.** They could be hidden from the roadmap by default, with a toggle to show them.
- **Undo.** The log records every change, but a one-step undo after a move would be faster.
- **Real users.** Test with 3–5 product managers, using the same five tasks.
