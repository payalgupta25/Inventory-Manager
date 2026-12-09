# AI prompts

These are representative prompts and AI-style responses reconstructed from the project conversations, not word-for-word transcripts. I used Codex as an AI assistant for planning and coding, then reviewed the direction, tested the features, and clarified requirements when the result did not fit the way I wanted the app to work.

## Understanding the assignment and choosing a starting point

### Prompt

I have attached the assignment brief. I have read it and understand that it has ten main requirements, including role-based access and inventory work. Before we start coding, can we discuss the best way to approach it? I am considering React with either Express/Node or FastAPI, and PostgreSQL or MongoDB. I want to split the work into small parts and start with authentication, since staff and managers will have different permissions. I am thinking that a new signup should always create a staff account. Could you compare the stack options, explain the trade-offs in simple terms, and help me plan the first steps instead of jumping straight into code?

### What you got

Given that you are already considering React, I would lean toward Express with Node for the API. FastAPI is also a strong choice, especially if you prefer Python and its request validation, but it would mean working across two languages in this project. Express keeps the frontend and backend in JavaScript and is a direct fit for the routes you need. For the database, I would choose PostgreSQL over MongoDB: users, locations, assignments, items, and movements are related, and stock updates need transactions and constraints to keep balances consistent. Prisma can make those relations and schema migrations easier to maintain. I would build this in stages: authentication and role checks first, then the inventory schema, followed by manager and staff workflows that use the same rules.

### What you corrected

I kept the registration rule explicit: the server assigns `STAFF` to every public signup, even if someone tries to send a different role from the browser. I also wanted the choices explained before implementation, rather than treating the first stack suggestion as automatic approval. We used the assignment as the boundary for required work, then discussed the sequence and trade-offs for each larger decision.

## Keeping manager access safe and testable

### Prompt

Anyone should be able to sign up as staff, but they must not be able to choose Manager on the registration form. How should I create manager accounts securely? I also need interviewers to be able to test the manager routes during review, so a process that only I can run locally may not be enough. What is a safe way to provision a manager without exposing a public “make me a manager” option?

### What you got

I would keep manager creation out of public registration. The signup endpoint should assign `STAFF` on the server and ignore any role value sent by the browser; hiding a Manager option in the UI alone is not security. For this project, a trusted seed command or a controlled database operation is a simple way to create the initial manager without building a full administration system. Since reviewers need to test the manager routes, provision a dedicated demo manager through that trusted process and provide its credentials securely for review. If this becomes a real multi-organization product, I would then add an owner-controlled invitation or promotion flow with its own audit trail.

### What you corrected

The first answer concentrated on preventing privilege escalation, but it did not fully address the review experience: interviewers also need a practical way to enter the manager area. I pointed out that gap, then provisioned a manager profile through a trusted private setup so the deployed routes could be demonstrated. The public signup remains staff-only. A proper invitation or owner-managed manager screen would be a separate feature, because it needs its own authorization and recovery rules.

## Choosing useful dashboard analytics

### Prompt

The database has items linked to categories, stock movements linked to items and locations, staff linked to assigned locations, and reorder levels that can differ by location. What should the manager dashboard calculate from this data? I want useful signals, not just counts of records. Please suggest a few practical metrics and charts, and be careful not to add quantities together when they use different units. I especially want to see where stock is held, what is moving over time, and what needs attention at each location.

### What you got

I would make the dashboard answer four quick questions first: how many active items are in the catalog, what needs reorder attention, how much movement was recorded today, and how many distinct items moved this week. Then I would add a trend chart for receipts and issues over the last eight weeks. Keep that chart grouped by unit of measure—adding 20 pieces to 4 rolls would not tell a manager anything useful. For current stock, show separate breakdowns by location and category, again keeping each unit separate, and include a short list of recent movements so the manager can see what changed. Staff assignment counts belong in the locations-and-team view, where the manager can act on them, rather than being mixed into stock quantities. I would keep the first screen focused and make the more detailed analytics load after the headline figures.

### What you corrected

I emphasized that a low-stock alert needs to identify a particular item at a particular location. If one warehouse has plenty while another is below its threshold, a company-wide sum can hide the shortage that needs action. I also asked that unlike units remain separate, and that staff assignment counts be answered from assignment data rather than inferred from stock movement. Once the analytics were implemented, their request was separated from the headline summary so the dashboard could show its first useful numbers before loading the heavier charts.

## Making the item CSV useful for a first-time setup

### Prompt

I tested the item CSV and rows failed because the category in the file did not exist yet. For someone importing a catalog into a fresh stockroom, can a new category be created automatically when a valid item row uses it? Please make sure duplicate SKUs are not silently overwritten, invalid rows do not create stray categories, and the report tells me which categories were added. Also explain why the receipts CSV needs both an SKU and a location: the SKU identifies which product gets the quantity, and the location says where that stock is received.

### What you got

For the first version, I would require the category to exist already and reject a row whose category name cannot be matched. That avoids creating duplicate categories because of a typo. I would still make the importer’s report explain the exact row and problem so the person can fix it. A receipt CSV has a different job: its SKU must match an existing item, its location must match an existing place, and its quantity and unit record a receipt for that item at that place. I would not create a location from a receipt row, because a misspelled location could put stock in the wrong place. After seeing how this behaved during a fresh catalog import, we can decide whether category creation should be automated there.

### What you corrected

I clarified where automation was helpful and where it could be risky. Creating a category as part of importing a valid catalog item saves a separate setup step, but a receipt file should not create a product or location: a typo in either could put stock in the wrong place. Receipts must match an existing SKU and location, and the unit must match the item. The row is handled so a failed item does not leave an unused category behind, while duplicate SKUs are reported rather than overwritten.

## Preparing CSV files to verify imports and exports

### Prompt

I want to test the bulk inventory feature with realistic sample files. Please give me a small item CSV using the exact required columns `sku`, `name`, `category`, `unit_of_measure`, and `reorder_level`, plus a receipt CSV using `sku`, `location`, `quantity`, and `unit_of_measure`. Include a couple of rows, keep the values consistent between the files, and explain what each receipt row will do to stock.

### What you got

Sure—here are two small files that use the feature’s required columns and refer to the same SKUs:

```csv
sku,name,category,unit_of_measure,reorder_level
KEY-001,Keyboard,Electronics,piece,10
TAPE-001,Packing tape,Packaging,roll,5
```

```csv
sku,location,quantity,unit_of_measure
KEY-001,Delhi Warehouse,50,piece
TAPE-001,Gurugram,12,roll
```

The item file creates the catalog records; the receipt file records stock movements for those items. For example, the first receipt adds 50 keyboards at Delhi Warehouse. Make sure both location names already exist in Stockroom and that each unit matches its item. The item importer can create a missing category for a valid new item, but it should not replace an existing SKU. Export is separate: it gives you a stock snapshot by item and location and does not change inventory.

### What you corrected

I checked that the sample columns match the feature’s actual templates and that each receipt SKU exists in the item file. There is no category in a receipt because the SKU already leads to the item and its category; repeating the category there would create another opportunity for mismatched data. I also made the location name and unit explicit. That way, a receipt is understandable to the person uploading it and the backend can reject a location typo or unit mismatch instead of applying questionable stock.

## Adding alerts people can notice and understand

### Prompt

I have not built alert notifications before. Can you explain a simple way to tell a manager when stock is low, including a badge in the app and an indicator in the browser tab? I would also like an optional sound, but it should not surprise people or play when they have turned it off. Alerts need to show which item and location need attention. What browser features can do this without adding a large notification library?

### What you got

Yes. I would treat this first as an in-app alert, rather than a desktop push notification. Use the active low-stock results from the API to show a count on the bell, put that count in `document.title`, and add a small red mark to the favicon so the browser tab stands out. The bell should open a page that tells the manager exactly which item and location need attention, with the available quantity and reorder threshold. For sound, the browser’s Web Audio API can generate a short tone without adding an audio file or notification library. Keep it off until the user enables it with a click, because browsers commonly block audio that starts without user interaction. This approach works while the app is open; it does not promise an OS notification after the site has been closed.

### What you corrected

I chose location-specific alerts instead of adding together stock from every location. A surplus at one warehouse must not hide that another location has fallen below its reorder level, so the alert itself needs to keep the item-and-location pair visible. I also wanted the badge and browser-tab signal to lead to a useful list, not just make noise without explaining what needs attention. The sound stays optional because an unexpected audio alert can be distracting, and browser permission rules mean it should only play after the user has enabled it.
