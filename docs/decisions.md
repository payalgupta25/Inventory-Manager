# Decisions

These are the choices that changed how I built Stockroom. I included the alternatives I considered and the practical downside of each choice, rather than presenting every choice as an obvious win.

## Decision 1 — Keep the backend in JavaScript

- **Chose:** Node.js with Express for the API, alongside the React frontend.
- **Rejected:** A Python backend such as FastAPI.
- **Why:** I wanted to stay with a language I was already using in the frontend. Keeping both sides in JavaScript made it easier for me to follow data from a form, through an API route, and into the database without switching languages. Express also let me keep the API small and direct. The trade-off is that I had to put more thought into validation and route organization myself than I might get from a more opinionated framework.

## Decision 2 — Use relational PostgreSQL for inventory

- **Chose:** PostgreSQL through Supabase, with Prisma for the data model and migrations.
- **Rejected:** MongoDB or another document-first database.
- **Why:** The important records have clear relationships: items belong to categories, staff are assigned to locations, and each stock movement belongs to an item, actor, and location or transfer pair. Transfers also need to be written atomically. PostgreSQL constraints and transactions suit that model better than treating the records as independent documents. Prisma made the relations and schema changes easier for me to inspect. I chose Supabase partly because I had used it before and could get a managed database running quickly. The trade-off is that I had to understand connection pooling and its limits on the free plan.

## Decision 3 — Treat movements as the source of truth

- **Chose:** An append-only movement ledger and calculated balances, rather than an editable stock quantity stored on each item/location.
- **Rejected:** Updating a quantity field directly whenever stock changes.
- **Why:** If the app only overwrites a number, it becomes hard to explain where that number came from or repair it when someone makes a mistake. With receipts, issues, transfers, and adjustments recorded as events, the current balance can be reconstructed and the history stays visible. Transfers are saved together in a transaction, and database triggers protect movement and item-history rows from later edits or deletion. The trade-off is that calculating balances and analytics means aggregating more movement rows as the ledger grows.

## Decision 4 — Do not let people choose “manager” at sign-up

- **Chose:** Public registration creates staff accounts; manager access is granted through a controlled setup path, such as the one-time manager seed/setup process.
- **Rejected:** A role dropdown on the sign-up page or an open endpoint that promotes an account to manager.
- **Why:** If a new user could select their own role, anyone could grant themselves manager permissions. That would make the server-side role checks meaningless. Keeping manager creation separate is safer and still lets the reviewer use the supplied manager demo account. The trade-off is that creating the first manager is less convenient and needs a setup step outside normal sign-up.

## Decision 5 — Alert on stock at each location

- **Chose:** Compare an item's balance at each location with that location's threshold, falling back to the item's default reorder level when there is no location override.
- **Rejected:** Compare only the sum of an item's stock across every location against one threshold.
- **Why:** A large balance in one warehouse can hide a shortage in another. For example, Gurugram could be below its reorder point while Delhi has two or three times the needed stock; the combined total would look healthy even though staff at Gurugram need a replenishment. Per-location alerts make the shortage visible where it is happening. The trade-off is more alert rows for managers to review, and this interpretation differs from the assignment's wording about an item-level total across locations.

## Decision 6 — Let item imports create missing categories

- **Chose:** When an item CSV row names a category that does not exist, create that category as part of importing the valid item row. Keep row-level results, reject duplicate SKUs rather than overwriting them, and report which categories were added.
- **Rejected initially:** Require every category to be created in the app before the item CSV could be imported.
- **Why:** The original behavior interrupted a bulk setup workflow for a small piece of data that was already named in the CSV. Creating the category made initial catalog import more practical, while the required category column still makes the relationship explicit.
- **Later reversed:** I first required categories to exist before item import. After trying the workflow and seeing rows fail only because a category had not been pre-created, I changed the import to create missing categories. I kept receipt imports stricter: their SKU and location must already exist, and the unit must match the item. A receipt should add stock to known records; guessing a new item or location from a receiving file could silently put stock in the wrong place.

## Decision 7 — Keep movement entry explicit; defer a drag-and-drop board

- **Chose:** Keep a clear movement form that records the movement type, item, location or transfer endpoints, quantity, and any required adjustment reason. Defer a large drag-and-drop inventory board.
- **Rejected for now:** Showing every item and location as a tile that users drag around to record stock changes.
- **Why:** Drag-and-drop sounded faster and more distinctive, but a board with hundreds of items or locations would be difficult to scan. A misplaced drop could also record a consequential stock movement. The current form makes the choices explicit and lets the server validate them, though selecting items and locations is still repetitive and needs a better large-catalog experience. I would revisit searchable selection first, and consider drag-and-drop only as a carefully confirmed shortcut if it proves easier in real use.
