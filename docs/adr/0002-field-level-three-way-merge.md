# 0002 — Field-level three-way merge instead of locks

**Context.** Planning is collaborative: several people edit the same concept or item in the same hour. Locks get
forgotten; last-write-wins silently loses work.

**Decision.** Every write sends the fields it changes and the values the client saw for them (`base`). The server
merges field by field against the current record: fields nobody else touched are applied, a field changed by someone
else in the meantime is a conflict returned with both values. Batches of writes are all-or-nothing.

**Consequences.** No lost updates and no lock management. The client must keep the values it showed; arrays are merged
as whole values, so two people editing the same list conflict rather than interleave.
