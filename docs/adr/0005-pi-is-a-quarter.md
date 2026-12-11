# 0005 — A PI is a roadmap quarter, with optional own dates

**Context.** Teams plan program increments (PIs) with goals, key results and the items that deliver them. Some teams'
PIs follow the calendar quarter, others start a week or two off it.

**Decision.** A PI is identified by its roadmap quarter (`27Q1`); the items planned for that quarter are the PI's
items. A `pis` record may give the PI its own start and end dates and a name; without it the calendar quarter applies.
PI goals are separate records (one per goal) so two people editing different goals never conflict; an item serves at
most one goal per PI, enforced on the server.

**Consequences.** Simple planning and reporting. A team whose PIs do not align with quarters sees the right dates, but
items are still assigned by quarter; a fully independent PI calendar would need items to reference PIs directly.
