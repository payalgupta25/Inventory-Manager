# Plan

I started by reading the assignment and separating its ten required goals into a few groups: account and role setup; manager work; staff work; and the shared stock ledger, history, alerts, imports, and reporting. I used those groups to plan the build, rather than trying to make every page at once. The sessions below are a reconstruction from the work and Git history, not a stopwatch log.

## How I broke the work into sessions

### Session 1 — Understand the requirements and establish the app

I read the README, identified the ten required outcomes, and noted which actions belonged to managers and which belonged to staff. I set up the React/Vite frontend and Node/Express backend so I could work on each side of the app.

### Session 2 — Build authentication and role foundations

I implemented registration and sign-in, connected the frontend forms, and checked the API with Postman. I started here because almost every later feature depends on knowing who is signed in and what role they have. The backend issues a token and checks the user's session and role before allowing protected actions; the frontend is not trusted to enforce permissions by itself.

### Session 3 — Model the inventory and get an early deployment working

I created the Prisma schema and migrations for users, categories, items, locations, assignments, movements, history, and alert state. I also deployed the first version early, which exposed hosting and environment configuration issues while the project was still small. I wanted the database relationships and stock rules settled before building screens that depend on them.

### Session 4 — Implement the inventory API and connect the role-based workflows

I built the manager and staff routes for catalogue setup, assignments, stock movements, item history, and server-side item search. I used Postman to check the routes, then connected the frontend pages to them. I worked on the backend rules before polishing the pages so that permissions, valid movement shapes, and stock balances would be enforced even if someone bypassed the interface.

### Session 5 — Add alerts, analytics, and bulk workflows

Once movement records existed, I added the dashboard and low-stock alert calculations. I then added CSV item and receipt imports and stock export. This order mattered: reporting and alerts need trustworthy ledger data, and receipt imports should create the same traceable movement records as an ordinary receipt rather than inventing a separate stock-update path.

### Session 6 — Polish, investigate extra ideas, and finish the documentation

I added dark mode, more distinctive loading feedback, alert navigation and sound, and adjusted the sign-in duration after it interrupted use too often. I also explored the Stockroom assistant as an optional, read-only way to ask questions about live inventory. I am now finishing the written documentation. The assignment asked for these notes to be kept as the work happened; deferring them to the end made it harder to reconstruct details, so I used the commit history and current code and marked estimates as estimates.

## What order I built in, and why

The order was: **requirements → authentication → data model → backend rules → frontend workflows → alerts and analytics → CSV tools → polish and optional ideas**.

Authentication came first because the app has two roles with different permissions. The schema came next because stock movements, item history, and staff assignments need reliable relationships. I built and checked the API rules before relying on the UI, especially for location access and transfers. The dashboard and alerts came after the ledger because they depend on calculated stock balances. CSV receipt import came after normal movement recording so imported receipts would follow the same validation and audit path. I left visual experimentation and optional agent features until the main inventory paths existed.

## What I estimated versus what it actually took

The assignment described roughly 12 hours as a guide. I approached the scope with that guide in mind, but the project took **more than 24 hours by my rough estimate**. I did not track time per session, so I cannot give a precise total or a trustworthy hour-by-hour estimate. Deployment, database and hosting troubleshooting, API/frontend integration, the CSV edge cases, and iterations after trying the workflows all added time beyond the core feature build.

## What I cut or left for later when time got tight

- **A more carefully designed and tested interface.** I relied heavily on GPT for much of the UI implementation and did not leave enough time to sketch and compare interaction ideas myself. The current movement flow still asks users to make repeated item and location selections. I considered drag-and-drop, but did not build a large board because it could become difficult to scan with many items and locations and could make accidental movements easier. I want to revisit the selection experience deliberately.
- **Optional inventory automation.** I did not build demand forecasting, automatic reorder placement, voice-driven stock changes, supplier records, barcode lookup, unit conversion, lot tracking, low-stock email, or printable pick lists and labels. A manager-reviewed reorder suggestion would be a sensible next step before any automatic purchasing.




