# Submission

## Links

- **GitHub repository:** [Inventory Manager](https://github.com/payalgupta25/Inventory-Manager)
- **Live application:** [Stockroom](https://inventory-manager-vert.vercel.app/)

## Notes for the reviewer

- The frontend is hosted on Vercel, the API on Render, and PostgreSQL on Supabase. On Render's free plan, the backend may sleep while idle, so the first request can take longer while it wakes up.
- The optional Stockroom assistant depends on the Gemini API and may be unavailable if that service times out or its key/quota is unavailable. The core inventory workflows do not depend on the assistant.
- The app is seeded with demo inventory so the dashboard and stock workflows have data to explore. Use the role-specific credentials below to compare manager and staff permissions.

## Demo credentials

| Role | Email | Password |
|------|-------|----------|
| Manager | `manager@gmail.com` | `111111111111` |
| Staff | `payalgupta425@gmail.com` | `Icanintern@25` |

## Stack

| Layer | What you used | Why |
|-------|---------------|-----|
| Frontend | React 19, Vite, JavaScript, React Router | I chose React for reusable pages and interaction patterns, with Vite for a quick, lightweight frontend build. I considered a more full-stack framework, but keeping the browser app separate from the API made the client/server boundary clear and let me deploy the frontend independently. The trade-off is that I must manage API requests, loading states, and authentication across that boundary. |
| Backend | Node.js, Express 5, Prisma 6 | I considered a Python backend as well as Node.js. I chose Node because the frontend is JavaScript, so using JavaScript on both sides keeps the project in one language and makes the request/response flow easier for me to follow. Express keeps the API small and explicit; Prisma gives typed database models and migrations. The trade-off is that I own more API validation and structure than I would with a larger batteries-included framework. |
| Database | PostgreSQL on Supabase | I considered PostgreSQL and a document database such as MongoDB. Inventory is relational: items belong to categories, staff are assigned to locations, and movements link items, users, and locations. PostgreSQL transactions and constraints fit the stock ledger and atomic transfers well, and SQL is useful for location and time-based analytics. I had also used Supabase in an earlier project, so I could move faster with a tool I knew while still using managed PostgreSQL. The trade-off is that connection-pooler settings need care, especially on a small free plan. |
| Hosting | Vercel (frontend), Render (backend), Supabase (database) | I chose these free tiers to make the app reachable without adding hosting cost: Vercel serves the frontend, Render runs the API, and Supabase manages PostgreSQL. The trade-off is that free services can sleep or have tighter connection limits, so the first request can be slow and the database URLs must use the correct pooler settings. |

## Goal checklist

| # | Goal | Status | Notes |
|---|------|--------|-------|
| 1 | Accounts and roles | Done | Email/password accounts and manager/staff permissions are enforced by the API. Public sign-up creates staff accounts; manager access is granted through a controlled setup process rather than an open role selector. |
| 2 | Items | Done | Managers can create, edit, archive, and restore items with SKU, category, unit, and reorder information. Categories are managed separately. |
| 3 | Stock movements | Done | The app records receipts, issues, transfers, and manager adjustments, with the user and relevant locations attached to each ledger entry. Item pages show movement history. |
| 4 | Stock ledger | Done | On-hand stock is derived from movements. Transfers are recorded as an atomic operation and cannot make the source balance negative. Adjustments require a reason; recorded movements are not edited or deleted. |
| 5 | Location assignment | Done | Managers assign staff to locations. Staff movement permissions are limited to their assigned locations; managers can work across locations. |
| 6 | Finding items | Done | The item list supports server-side search, filters, sorting, and pagination, including stock and reorder-related filters. |
| 7 | Bulk import and export | Done | CSV workflows import items and receipts with row-level results, and export stock by item and location. Import receipts are recorded as normal movements and protected against duplicate imports. |
| 8 | Dashboard | Done | The dashboard includes the requested headline metrics, category and location stock summaries, and receipt/issue activity over the recent weeks. |
| 9 | History you cannot rewrite | Done | Item history records creation, field changes, and notes with actor and time. The history is append-only in the application. |
| 10 | Low-stock alerts | Done | Alerts are tracked and dismissed per item and location, and can reappear after stock recovers and falls below the threshold again. The assignment describes an item-level threshold across all locations; the current per-location alert choice is more actionable for local staff but differs from that exact scope. |

## How much time did you actually spend?

More than 24 hours by my rough estimate. I did not run a timer, so this is reconstructed from the work sessions rather than an exact total. It was substantially more than the assignment's 12-hour sizing guide, partly because I spent time on deployment, troubleshooting, and improving the workflows and interface as well as building the required features.

## What would you do next, with another 12 hours?

I would spend the time in this order, starting with small, reviewable versions of each idea:

1. **Prototype a voice-driven stock-movement automation.** Let a manager say, “Move 16 keyboards from Gurugram to Delhi Warehouse.” The system would turn that into a movement draft, check permissions and available stock, then ask for confirmation before writing to the ledger. This could reduce repeated searching and dropdown selection while keeping the final action under the manager’s control.
2. **Build explainable reorder suggestions.** Use historical issues and receipts by item and location to estimate demand and show a suggested quantity with the data behind it. I would start with recommendations for manager review rather than automatic purchasing, so unusual demand does not silently create an order.
3. **Add a proactive inventory-exception agent.** Watch for patterns such as a sudden usage spike, repeated adjustments, or an item likely to run out before its usual replenishment. For each flag, show the movements and recent demand that triggered it, then suggest a next step for the manager to review instead of changing stock automatically.



## What are you least happy with in this codebase, and why?

I am least happy with how much confidence I have in the less-used paths. The manager flows received more attention, while staff workflows still need a thorough end-to-end pass. The optional Gemini assistant also depends on an external service and has timed out during development, so I would improve its failure handling and verify its role-specific answers before relying on it. Finally, the current item and location selection flow can become slower with a very large catalogue; I would validate it with realistic data before deciding which interaction to redesign.
