# Database schema

The database is PostgreSQL, managed through Prisma. I used the current `schema.prisma` together with the migration SQL to write this down: some important rules, such as the ledger's append-only triggers and movement-shape checks, live in migrations and are not visible as ordinary Prisma field annotations.

Prisma `String` columns without a native type annotation become PostgreSQL `TEXT`. `String @db.VarChar(n)` becomes `VARCHAR(n)`, `String @db.Text` is also `TEXT`, `DateTime` is `TIMESTAMP(3)`, and the decimal quantities and thresholds are `DECIMAL(12,3)`. A `?` means the column may be `NULL`. IDs are stored as `TEXT`; Prisma's `cuid()` generates them in the application client.

## Enums

These are PostgreSQL enum types, so the database rejects values outside each list:

| Enum | Values | Used by |
|------|--------|---------|
| `UserRole` | `MANAGER`, `STAFF` | `User.role`, `AssistantConversation.userRole` |
| `MovementKind` | `RECEIPT`, `ISSUE`, `TRANSFER`, `ADJUSTMENT` | `StockMovement.kind` |
| `AdjustmentDirection` | `INCREASE`, `DECREASE` | `StockMovement.adjustmentDirection` |
| `ItemHistoryKind` | `CREATED`, `FIELD_CHANGE`, `NOTE` | `ItemHistory.kind` |
| `AssistantMessageRole` | `USER`, `ASSISTANT` | `AssistantMessage.role` |

## Tables and columns

### `User`

| Column | PostgreSQL type | Meaning |
|--------|-----------------|---------|
| `id` | `TEXT` primary key | Prisma-generated user ID. |
| `name` | `VARCHAR(80)` | Display name. |
| `email` | `VARCHAR(254)` unique | Sign-in email. |
| `password` | `VARCHAR(255)` | Password hash; the application hashes passwords before saving them. |
| `role` | `UserRole`, default `STAFF` | Manager or staff permissions. New accounts default to staff. |
| `createdAt` | `TIMESTAMP(3)`, default current time | Account creation time. |
| `updatedAt` | `TIMESTAMP(3)` | Updated by Prisma when the user record changes. |

### `AuthSession`

| Column | PostgreSQL type | Meaning |
|--------|-----------------|---------|
| `id` | `TEXT` primary key | Session ID. |
| `userId` | `TEXT`, foreign key to `User.id` | Account this session belongs to. |
| `expiresAt` | `TIMESTAMP(3)` | Time after which the session is no longer valid. |
| `revokedAt` | `TIMESTAMP(3)`, nullable | Set when the session is explicitly revoked. |
| `createdAt` | `TIMESTAMP(3)`, default current time | Session creation time. |

### `Category`

| Column | PostgreSQL type | Meaning |
|--------|-----------------|---------|
| `id` | `TEXT` primary key | Category ID. |
| `name` | `VARCHAR(60)` unique | Manager-maintained category name. |
| `createdAt` | `TIMESTAMP(3)`, default current time | Creation time. |
| `updatedAt` | `TIMESTAMP(3)` | Updated by Prisma when the category changes. |

### `Item`

| Column | PostgreSQL type | Meaning |
|--------|-----------------|---------|
| `id` | `TEXT` primary key | Item ID. |
| `sku` | `VARCHAR(64)` unique | Stock-keeping code. |
| `name` | `VARCHAR(120)` | Item name. |
| `description` | `TEXT`, nullable | Optional description. |
| `unitOfMeasure` | `VARCHAR(24)` | Unit used for quantities, such as `piece` or `box`. |
| `reorderLevel` | `DECIMAL(12,3)`, default `0` | Default reorder threshold. A database check prevents negative values. |
| `archivedAt` | `TIMESTAMP(3)`, nullable | `NULL` means active; otherwise records when it was archived. |
| `categoryId` | `TEXT`, foreign key to `Category.id` | Required category. |
| `createdAt` | `TIMESTAMP(3)`, default current time | Creation time. |
| `updatedAt` | `TIMESTAMP(3)` | Updated by Prisma when the item changes. |

On-hand quantity is deliberately **not** a column on `Item`; it is calculated from the movement ledger for each location.

### `Location`

| Column | PostgreSQL type | Meaning |
|--------|-----------------|---------|
| `id` | `TEXT` primary key | Location ID. |
| `name` | `VARCHAR(100)` unique | Location name. |
| `createdAt` | `TIMESTAMP(3)`, default current time | Creation time. |
| `updatedAt` | `TIMESTAMP(3)` | Updated by Prisma when the location changes. |

### `StaffLocation`

This is the explicit join table for staff-to-location assignment.

| Column | PostgreSQL type | Meaning |
|--------|-----------------|---------|
| `userId` | `TEXT`, part of primary key and foreign key to `User.id` | Assigned staff account. |
| `locationId` | `TEXT`, part of primary key and foreign key to `Location.id` | Assigned location. |
| `assignedAt` | `TIMESTAMP(3)`, default current time | When the assignment was created. |

The composite primary key `(userId, locationId)` prevents the same assignment being inserted twice. There is an index on `locationId` for finding the staff assigned to one location.

### `StockMovement`

This is the append-only inventory ledger. A transfer is one row with both endpoints; it is not represented as two independently editable rows.

| Column | PostgreSQL type | Meaning |
|--------|-----------------|---------|
| `id` | `TEXT` primary key | Movement ID. |
| `itemId` | `TEXT`, foreign key to `Item.id` | Item whose stock changed. |
| `kind` | `MovementKind` | Receipt, issue, transfer, or adjustment. |
| `quantity` | `DECIMAL(12,3)` | Positive amount of stock involved. The database rejects zero or negative quantities. |
| `adjustmentDirection` | `AdjustmentDirection`, nullable | Required for adjustments; tells whether stock is being increased or decreased. |
| `reason` | `VARCHAR(500)`, nullable | Required and non-blank for adjustments. |
| `locationId` | `TEXT`, nullable, foreign key to `Location.id` | Location for a receipt, issue, or adjustment; null for a transfer. |
| `sourceLocationId` | `TEXT`, nullable, foreign key to `Location.id` | Transfer origin; null for non-transfer movements. |
| `destinationLocationId` | `TEXT`, nullable, foreign key to `Location.id` | Transfer destination; null for non-transfer movements. |
| `importKey` | `VARCHAR(120)`, nullable, unique | Idempotency key for an imported receipt, so retrying the same row cannot record it twice. Ordinary movements can leave it null. |
| `recordedById` | `TEXT`, foreign key to `User.id` | User who recorded the movement. |
| `createdAt` | `TIMESTAMP(3)`, default current time | When the movement was recorded. |

The database checks that quantity is positive; a transfer has two different locations and no `locationId`; and every other movement has one `locationId` and no transfer endpoints. For adjustments, direction and a non-blank reason are required. The API additionally validates user permissions, active items, available stock, and that balances do not go negative.

### `ItemHistory`

| Column | PostgreSQL type | Meaning |
|--------|-----------------|---------|
| `id` | `TEXT` primary key | History event ID. |
| `itemId` | `TEXT`, foreign key to `Item.id` | Item being described. |
| `actorId` | `TEXT`, foreign key to `User.id` | User responsible for the event. |
| `kind` | `ItemHistoryKind` | Creation, field change, or note. |
| `fieldName` | `VARCHAR(60)`, nullable | Changed field for a field-change event. |
| `oldValue` | `TEXT`, nullable | Previous value for a field change. |
| `newValue` | `TEXT`, nullable | New value for a field change. |
| `note` | `TEXT`, nullable | Staff or manager note. |
| `createdAt` | `TIMESTAMP(3)`, default current time | When the event was recorded. |

The database checks that each event kind has the appropriate shape: creation events have no change or note fields, field changes have a field name and no note, and note events have a note and no field/value snapshot. A database trigger prevents updates and deletes.

### `LowStockAlertState`

One row represents dismissal state for one item at one location. The actual stock and whether it is currently low are calculated from `StockMovement` and the applicable threshold.

| Column | PostgreSQL type | Meaning |
|--------|-----------------|---------|
| `itemId` | `TEXT`, part of composite primary key and foreign key to `Item.id` | Alerted item. |
| `locationId` | `TEXT`, part of composite primary key and foreign key to `Location.id` | Location for this alert state. |
| `dismissedAt` | `TIMESTAMP(3)`, nullable | When a manager dismissed the alert; null means it is not dismissed. |
| `dismissedById` | `TEXT`, nullable, foreign key to `User.id` | Manager who dismissed it. Set to null if that user is deleted. |

### `ItemLocationThreshold`

An optional location-specific reorder level. If no row exists for a pair, the item-level `Item.reorderLevel` is used.

| Column | PostgreSQL type | Meaning |
|--------|-----------------|---------|
| `itemId` | `TEXT`, part of composite primary key and foreign key to `Item.id` | Item being configured. |
| `locationId` | `TEXT`, part of composite primary key and foreign key to `Location.id` | Location being configured. |
| `reorderLevel` | `DECIMAL(12,3)` | Location-specific threshold; a database check prevents negative values. |
| `createdAt` | `TIMESTAMP(3)`, default current time | When the override was created. |
| `updatedAt` | `TIMESTAMP(3)` | Updated by Prisma when the override changes. |

The composite primary key allows at most one override per item/location pair. An index on `locationId` supports location-based lookups.

### `AssistantConversation`

| Column | PostgreSQL type | Meaning |
|--------|-----------------|---------|
| `id` | `TEXT` primary key | Conversation ID. |
| `userId` | `TEXT`, foreign key to `User.id` | Owner of the conversation. |
| `userRole` | `UserRole` | Role associated with the conversation, used to keep manager and staff conversations separate. |
| `title` | `VARCHAR(80)`, default `New conversation` | Display title. |
| `createdAt` | `TIMESTAMP(3)`, default current time | Creation time. |
| `updatedAt` | `TIMESTAMP(3)` | Updated when a message is added. |

There is a `(userId, updatedAt)` index for listing a user's recent conversations.

### `AssistantMessage`

| Column | PostgreSQL type | Meaning |
|--------|-----------------|---------|
| `id` | `TEXT` primary key | Message ID. |
| `conversationId` | `TEXT`, foreign key to `AssistantConversation.id` | Conversation containing this message. |
| `role` | `AssistantMessageRole` | Whether the message came from the user or assistant. |
| `content` | `TEXT` | Message body. |
| `createdAt` | `TIMESTAMP(3)`, default current time | When it was added. |

There is a `(conversationId, createdAt)` index for reading messages in a conversation.

## Relationships

| Relationship | Cardinality | How it is represented |
|--------------|-------------|-----------------------|
| `User` → `AuthSession` | One-to-many | Each session has one `userId`; a user can have multiple sessions. |
| `Category` → `Item` | One-to-many | Each item has one required category; a category can contain many items. |
| `User` ↔ `Location` | Many-to-many | `StaffLocation` joins users and locations and also records `assignedAt`. |
| `Item` → `StockMovement` | One-to-many | A movement belongs to one item; an item can have many movements. |
| `User` → `StockMovement` | One-to-many | `recordedById` identifies the recording user. |
| `Location` → `StockMovement` | One-to-many across three named relations | A location can be the ordinary `location`, a transfer `sourceLocation`, or a transfer `destinationLocation`. Each of those foreign keys is optional because a row uses either the ordinary location or the transfer pair. |
| `Item` → `ItemHistory` and `User` → `ItemHistory` | One-to-many from each parent | Each event belongs to one item and one actor. |
| `Item` ↔ `Location` for reorder overrides | Many-to-many | `ItemLocationThreshold` joins them and stores the threshold and timestamps for that pair. |
| `Item` ↔ `Location` for alert state | Many-to-many state pairs | `LowStockAlertState` uses the item/location pair as its primary key and stores dismissal information. |
| `User` → `AssistantConversation` | One-to-many | Each conversation belongs to one user; a user can have several conversations. |
| `AssistantConversation` → `AssistantMessage` | One-to-many | Each message belongs to one conversation. |
| `User` → dismissed alert states | One-to-many, optional on the alert row | `dismissedById` may be null; each dismissal, when present, points to one user. |

There are no implicit Prisma many-to-many relations. The two many-to-many relationships that need extra data use explicit join tables (`StaffLocation` and `ItemLocationThreshold`); alert dismissal uses its own item/location state table.

## Indexes

Besides primary keys and the unique indexes listed above, the migrations add these lookup indexes:

| Table | Indexed columns | Helps with |
|-------|-----------------|------------|
| `AuthSession` | `(userId, expiresAt)` | Finding a user's sessions and checking expiry. |
| `Item` | `(categoryId, archivedAt)`, `name` | Category/active-item filters and name lookups. |
| `StaffLocation` | `locationId` | Listing staff assigned to a location. |
| `StockMovement` | `(itemId, createdAt)`, `(locationId, createdAt)`, `(sourceLocationId, createdAt)`, `(destinationLocationId, createdAt)`, `(recordedById, createdAt)` | Item history, location balances/history, and user activity over time. |
| `ItemHistory` | `(itemId, createdAt)` | Reading an item's timeline in date order. |
| `ItemLocationThreshold` | `locationId` | Finding thresholds for a location. |
| `AssistantConversation` | `(userId, updatedAt)` | Listing a user's most recently active chats. |
| `AssistantMessage` | `(conversationId, createdAt)` | Reading a conversation's messages in time order. |

The composite primary keys on `StaffLocation`, `LowStockAlertState`, and `ItemLocationThreshold` also serve as indexes beginning with `userId` or `itemId`, respectively.

## Database constraints and application rules

The database owns rules that must stay true regardless of which API code writes a row:

- Primary keys, unique email/category/location names, unique item SKUs, unique non-null import keys, and the two composite join/state keys.
- Foreign keys and their delete behavior. Sessions and assistant conversations/messages cascade with their owners; deleting a category or an item/location referenced by movements is restricted; assignment, threshold, and alert rows cascade with their item/location; a deleted dismissing user is set to null.
- PostgreSQL enums, positive movement quantity, non-negative reorder levels, and the allowed movement, adjustment, and history field shapes.
- Triggers make `StockMovement` and `ItemHistory` append-only, including against a future API path that accidentally attempts an update or delete.

The API owns rules that depend on the signed-in user's role, current assignments, or the stock ledger as a whole:

- Managers can manage the catalogue, locations, assignments, thresholds, and adjustments. Staff can record only permitted movement types at locations assigned to them. These checks happen on the server, not just in the UI.
- Archived items cannot receive new movements. A transfer/issue/decrease adjustment is rejected if the source location does not have enough stock. The movement and balance checks run inside a serializable transaction; concurrent-write conflicts are retried a limited number of times.
- Input length, decimal precision, CSV row limits, and receipt unit-of-measure matching are checked before writes. The database repeats key invariants such as positive quantities and uniqueness so a missed API check cannot silently corrupt those fields.
- Whether a row currently appears as a low-stock alert is derived by summing ledger movements and comparing against the location override or item default. The alert table stores dismissal state, not a cached stock balance.

I kept authorization and balance calculations in the API because they need the current user and multiple ledger rows; I kept structural validity, uniqueness, and referential integrity in PostgreSQL because those should hold for every write.

## What is deliberately duplicated?

There is no stored on-hand balance. Keeping only the movement ledger avoids two sources of truth that could drift apart. The location reorder override is also sparse: only exceptions are stored, and all other locations use the item's default.

Two small snapshots are intentional. `ItemHistory.oldValue` and `newValue` keep the values as they were when a field changed (for example, the category name), so the timeline remains readable if the current record changes later. `AssistantConversation.userRole` records the role associated with that conversation so manager and staff chats can be kept separate. `StockMovement.importKey` stores an import idempotency token alongside the movement it protects; it is not a duplicate of stock data.

## How the schema changed

The migrations show the schema's progression:

1. **Authentication:** added `User` and `AuthSession`, with roles and expiring/revocable sessions.
2. **Inventory core:** added categories, items, locations, staff assignments, movements, item history, and initial item-level alert dismissal state. The same migration added checks for movement shapes and history event shapes, plus append-only triggers for movements and history.
3. **Location-specific stock controls:** added `ItemLocationThreshold` and changed alert dismissal state from one row per item to one row per item/location. Existing dismissals were copied to the locations that existed during that migration.
4. **CSV receipt safety:** added nullable unique `StockMovement.importKey` so a retried import does not duplicate a receipt.
5. **Assistant history:** added role-scoped conversations and their messages. The assistant reads live inventory data through application queries; answers themselves are stored as chat messages, not as inventory facts.

`DIRECT_URL` in `schema.prisma` is a Prisma connection setting for migration commands; it does not add a database table or column.

## What would be stressed first at 100× the data?

The first pressure point would likely be queries that calculate stock by summing the full movement ledger. Balances, low-stock alerts, dashboard totals, and assistant lookups repeat variations of those sums. The current indexes support common item, location, actor, and history lookups, but at much larger movement volume, aggregation and joins—especially across item/location combinations—would become expensive before basic inserts do.

I would measure the real queries with PostgreSQL query plans, then consider a transactionally maintained balance projection or periodic snapshots while keeping `StockMovement` as the source of truth. I would also review the OR filters across a movement's three location columns, add only indexes justified by query plans, and move large date-range analytics to pre-aggregated summaries. Bulk CSV work is currently bounded to 500 rows; if imports grew beyond that, I would process them in controlled batches and report progress rather than increasing the limit blindly.
