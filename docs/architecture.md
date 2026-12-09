# Architecture

## The short version

Stockroom is one web app with three main parts: the pages people use, an API that applies the rules, and a PostgreSQL database that keeps the records. The browser does **not** connect directly to the database. It sends requests to the API, and the API reads or changes the database.


```text
Manager or staff member
        │ uses the app in a browser
        ▼
React frontend — Vercel
        │ HTTPS requests with the signed-in user's token
        ▼
Express API — Render
        │ Prisma queries and transactions
        ▼
PostgreSQL database — Supabase

Optional assistant path:
Browser → Express API → Gemini API
                         │
                         └── API performs role-checked, read-only inventory lookups
```

This is a small, single API application rather than a collection of separate backend services. The frontend, API, and database are hosted separately, but they work together through normal HTTPS and database connections.

## What each part does and where it runs

| Part | What it does | Where it runs |
|------|--------------|---------------|
| **Frontend** | React pages for sign-in, dashboard, items, movement entry, locations/team, and alerts. It gathers input, shows results, and sends requests. | The built static site is served by Vercel. The React code runs in the user's browser. In development, Vite serves it locally. |
| **API** | Express routes and middleware check sign-in and roles, validate requests, enforce stock and location rules, and decide what data to return. Controllers use Prisma for database work. | Node.js runs on Render in production and locally with `npm start` during development. |
| **Database** | PostgreSQL stores users, sessions, items, locations, assignments, the movement ledger, history, alert state, and assistant conversations/messages. Prisma migrations create and update these tables. | Supabase manages the hosted PostgreSQL database. |
| **Prisma** | Translates the API's model-based queries into database operations. Its schema and migrations describe the stored data and database constraints. | The Prisma Client runs inside the API process. Migration commands are run separately when the database schema needs an update. |
| **Gemini assistant (optional)** | Receives a stock-related question and can ask the API's role-limited lookup tools for current data. It does not write stock movements or change assignments. | The API makes outbound HTTPS requests to Google's Gemini service. The API key stays on the server. If Gemini times out, the core inventory features still work. |

The frontend gets its API address from `VITE_API_BASE_URL` when it is built. In production this points to the Render API; in local development it defaults to `http://localhost:3000/api`. The API allows the configured frontend origin through CORS. Database credentials and the Gemini key are server environment variables; they are not sent to the browser.

## How sign-in and permissions work

After sign-in, the API returns a signed access token. The frontend keeps that token and sends it in the `Authorization: Bearer …` header for protected requests. For each protected request, the API verifies the token and checks its session record in PostgreSQL. That lets the server reject expired or revoked sessions.

The API then checks the user's role and, for staff movement requests, their location assignments. Hiding a manager button in the frontend is only a convenience; the API is responsible for refusing an unauthorized request.

## One action from screen to database: transferring stock

Here is what happens when a manager or assigned staff member records a transfer:

1. The user chooses the item, source location, destination location, and quantity on the **Record stock** page.
2. The frontend sends a `POST /api/inventory/movements` request to the Render API. It includes the access token and the transfer details; it does not send a new balance to save.
3. Express runs the authentication middleware. It verifies the token and confirms that the associated database session is still valid. The route then checks the user's role and location access.
4. The inventory controller validates the request, confirms the item and both locations exist, and rejects archived items, identical source/destination locations, or invalid quantities.
5. Inside a serializable database transaction, the API calculates the source balance by summing that item's ledger movements. If there is not enough stock, the transaction is rejected. Otherwise it inserts **one** `StockMovement` row containing the item, quantity, source, destination, and recording user. The transfer is not split into two separate writes that could get out of sync.
6. The API calculates the resulting location balances and commits the transaction. PostgreSQL constraints and triggers also protect movement shape, positive quantity, foreign-key references, and the append-only ledger rule.
7. The API returns the recorded movement and updated balances. The page shows a success message and refreshes the item's stock so the user can confirm where it is now.

The balances are derived from the ledger rather than saved as editable totals. A transfer adds its quantity to the destination's calculated balance and subtracts it from the source's calculated balance.

## What I chose not to build

- **A browser-to-database connection:** all writes go through the API so credentials stay private and permissions and stock rules have one server-side enforcement point.
- **Editable stock totals or a separate balance table:** the ledger is the source of truth. A cached balance could make larger datasets faster, but it would need careful transactional maintenance so it could not drift from the ledger.
- **Separate microservices, a message queue, or a real-time event platform:** the project is small enough for one API service, and those pieces would add deployment and operational work without being needed for the required workflows.
- **Automatic purchasing or AI-driven stock changes:** reorder suggestions and voice commands are ideas for future work. The assistant currently answers questions only; a person must use the normal movement flow to change stock. That keeps uncertain AI output from writing to the ledger.
- **The assignment's optional supplier, barcode, unit-conversion, lot-tracking, email, and print workflows:** I focused the available time on the core location-based ledger, permissions, imports, alerts, and reporting first.

The free hosting setup also has limits: Render may take time to wake after inactivity, and Supabase connection-pool settings matter when multiple app instances or local development connect at once. These affect response time and availability, not the rule that all inventory writes pass through the API.
