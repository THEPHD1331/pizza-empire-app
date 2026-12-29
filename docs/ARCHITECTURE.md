# Architecture

## Phase 08 persistence and interface

src/persistence/record.ts captures plain snapshots and migrates prior records. validation.ts checks structure, ownership, coordinates, routes, inventory and references. repository.ts uses IndexedDB transactions for the current and backup slots with revision checks. cloudRepository.ts mirrors signed-in records to a per-user Firestore document with the same versioned snapshot and an atomic revision transaction. The React session is recreated from validated data on load. Active work is retained and navigation grids are rebuilt from the restored layout. useLocalProgress.ts manages autosave, preferences and local/cloud mirroring. ProgressPanel.tsx provides the management interface and ProfilePanel.tsx exposes account statistics.


## Phase 07 construction

The editor enters a building mode that freezes fixed ticks. Typed commands in src/simulation/construction/editor.ts validate a prospective grid before updating station, seating and decoration records and the ledger. Preview runs the same command against a detached snapshot. Layout revisions invalidate navigation routes and trigger scene reconciliation. Catalogue definitions and palettes live in src/config/construction/catalogue.ts. The editor reads a detached floor plan and sends commands through the simulation boundary.


## Current construction and production

Snapshot version 7 adds construction state. The simulation validates expansion, table placement, movement, resale and automation upgrades in src/simulation/construction. Layout revisions invalidate stale commands and routing grids. The scene redraws the room when its size changes. Play uses one recipe without ingredient requirements. Earlier notes below describe the original ingredient-based design where they differ.

Prep tables, ovens and reception counters use capacity-aware resource claims. The default two worker lanes are stored as optional station data so older snapshots remain valid; production and output capacity helpers derive the same default when the field is absent. Quantity orders create independent production tasks up to their remaining pizza count, while counter shelf claims use remaining shelf space. Expansion level is part of order creation, where the configured 1.45 multiplier is rounded to safe integer coins and retained on the order total.


## Ownership and data flow

One React app owns one session created by the lazy state initializer in src/ui/App.tsx. The session holds a simulation and its HUD adapter. Neither React nor Phaser has a second writable copy of the business state.

1. React and the input controller send typed commands. Only start from ready, pause from running and resume from paused are legal mode changes. Movement, interactions and management commands require running mode. A rejected command preserves gameplay state.
2. Mode changes, item transfers, production completions, sales, upgrades and feedback use the typed bus in src/events/bus.ts. The HUD reads the committed state after a transfer. Rejections explain why an action could not run.
3. The Phaser Kitchen scene passes the frame delta in milliseconds to the rendering bridge. The simulation consumes 50 ms ticks at 20 Hz. Each frame contributes at most 250 ms, bounding catch-up to five ticks. Invalid or negative deltas contribute nothing. The delta clamp intentionally drops long gaps, so different frame partitions are equivalent only when no partition is clamped.
4. Running time advances the integer tick. The fractional remainder supports smooth display between ticks. Ready and paused frames preserve the tick and fraction. The browser visibility listener pauses hidden sessions. The player explicitly resumes.
5. The bridge passes a detached room snapshot for the static layout. It reads the chef's interpolated foot position, velocity, inventory, objective and selected station for each frame. Phaser owns pictures and camera smoothing.
6. src/store/hud.ts publishes selected state through a read-only Zustand interface on mode, target, feedback and elapsed-second changes. During production it refreshes job progress every four ticks and on completion. React never needs a stream of individual player positions.

## Movement and actions

The input controller under src/game/input combines keys and the touch stick. It rotates screen compass input into logical axes, then sends a bounded vector. src/simulation/core/movement.ts normalizes its magnitude, accelerates or brakes, then advances the feet in small axis-separated steps. Collision tests expand rectangular grid cells by the foot radius of 0.22 and inset the room edges by the same amount. The station and plant footprint list is static for this phase. Recompute it on layout revisions once construction arrives.

src/simulation/core/interactions.ts selects the nearest station access point within 0.82 grid units, breaking ties by stable station ID. The interaction command carries the station ID and action. The simulation checks mode, current target, restaurant ownership, remaining cooldown, station capability, stock and free capacity. The prompt selects the next required ingredient. Commands that collect, bake or shelve also carry the expected pizza ID, which is rechecked at execution. Inventory helpers construct both proposed inventories before either is replaced. Each unit counts once toward capacity. The six-unit prep buffer fits the largest recipe. Owned ingredient limits include the bag and prep buffer so players can return items.

Holding E or the action pointer repeats pickup or delivery on the same target after eight simulation ticks at level one. Quick hands reduces that delay to six then four ticks. Changing target or action, releasing the control, cancellation, pause or an invalid transfer stops the repeat. Input listeners are removed on unmount. React owns the captured joystick pointer and accessible buttons. Window blur and hidden tabs pause the session. Guide dialogs pause before capturing input.

## Production and economy

- src/simulation/production derives station status from jobs, shelf occupancy, staged inputs, availability and the current tick. The final prep drop verifies and subtracts all requirements on a candidate inventory, then commits one timed job. Its recipe and serial travel from prep to oven. Changing the selected recipe never rewrites an existing job.
- Every tick, due jobs attempt to add a unique item to their station output. If full, the completed job remains in its slot and retries next tick. Success removes the job before publishing productionCompleted. No rendering or wall-clock callback can produce an item. The oven accepts a prepared item directly into a free slot. Collection takes precedence when a pizza is ready.
- src/simulation/economy/management validates recipe selection, stock limits, recovery, upgrade costs and caps. The menu clears movement and repeat input while the simulation continues. Pause freezes all jobs.
- src/simulation/economy/ledger validates the signed amount, resulting balance, totals and sequence as safe integers. Sales are positive. Expenses are negative. A restaurant-scoped sequence numbers receipts. The newest 40 receipts are retained. Aggregate totals and paid keys survive eviction. Takeaway payments require a served order at the front of the line. Its ID is the payment key. An optional tip shares the same receipt.
- Commands calculate inventory changes before payment and finish committing state before publishing success events. Rejected actions can emit explanatory feedback only. Tuning lives in src/config/ingredients, recipes, economy and player.ts.

## Takeaway service

- src/simulation/pathfinding provides deterministic cardinal A* with a Manhattan heuristic over logical tiles. routeFor reuses a path until cancellation, a new goal or a grid revision. The goal is the counter's designated access point. No route enters its footprint.
- src/simulation/customers runs once per simulation tick. A seeded generator drives arrivals, guest type, demand jitter and recipe choice. Queue positions follow arrival order. Each moving guest holds the origin cell while claiming the next cell. Departures use a separate lane. A blocked approach releases the slot and sends the guest home. An unreachable exit is retried once per simulated second. Changing targets takes effect at a tile boundary. Frame interpolation uses transient previous positions.
- src/simulation/orders captures one recipe, quantity, total, creation tick and priority per ticket. Pending orders are visible in the queue. Only the front guest can be accepted, served or paid. Interaction commands carry the expected ticket ID. Acceptance selects the recipe if no raw ingredients are committed.
- Generic production continues without a ticket. The accepted order reserves matching serials, preferring the bag and counter shelf, then baked output, oven jobs and prep. A tie goes to the lower serial. Claims are recalculated after successful commands or production completions. Cancellation clears references in place. No stock is copied. Delivery verifies the full quantity against candidate bag and shelf inventories before committing. The guest then waits for payment without a patience timeout. Completed and cancelled orders leave memory with their guest. Ledger payment keys remain.
- Refill stock quotes the deficit for the shared starter ingredients. Its command carries the displayed total. The simulation rebuilds the quote using all owned units, checks capacity for all lines, and debits the ledger once before replacing the store inventory. A changed price, insufficient funds or empty quote leaves state unchanged. The free emergency refill is independent.

## World, rendering and lifecycle

Grid points use integer col and row. World points reserve x and y for continuous positions. The preview places each tile center at x = 56 x (col - row), y = 28 x (col + row + 1) before scaling and translation. The inverse in src/game/camera/projection.ts removes translation and zoom before solving for both axes. The camera follows with exponential smoothing and supports 0.85 to 1.75 times the room fit. The scene compares the interpolated feet against each prop footprint to order sprites. A soft cutout keeps the chef visible behind foreground equipment. Graphics never determine collisions.

The UI imports the Phaser entry asynchronously. Effect cleanup cancels pending imports, disconnects subscriptions and delegates resource disposal to src/game/mount.ts. This prevents duplicate mounts during React Strict Mode effect replay. ResizeObserver updates Phaser's canvas and the scene refits its pictures. Cleanup disconnects the observer, removes the canvas and requests Phaser destruction on the next frame. Audio and Phaser input are disabled. The input controller uses browser events. React owns the accessible controls and guide dialog.

## Dining and support

Dining tables carry a seat count, access tile, reservation owner and cleaning state. The customer system moves served diners to the reserved access tile and advances their meal timer. Table payments use the central ledger. The workforce scheduler assigns cleaning, table payments and procurement through the same task claims as production. The player can clean and collect payments beside a table.

The dining configuration controls unlocks, meal duration, reservation expiry and procurement budgets. Full tables fall back to takeaway. Fixed table footprints participate in collision and routing.

## Workforce

- src/config/employees defines roles, costs, salary intervals, work areas and skill scaling. The simulation runs src/simulation/workforce after customers and production on each fixed tick. Hiring uses a sequence check to reject repeated requests.
- The scheduler creates tasks from the front order and ranks pending work by priority and age. Worker priority breaks assignment ties. Reservations acquire the order and, for production, exclusive store, prep and oven access plus a counter shelf space claim. These conservative locks also apply to manual interactions. Ingredients and capacity are checked before reservation.
- Chefs use shared inventory transfers, prep and oven jobs. Cashiers use the same order actions as the player and serve food already on the shelf. Workers follow cached cardinal routes and do not block one another in transit. Each station claim is released on completion or cancellation.
- Dismissal, timeout, a blocked route or unpaid salary cancels the task. Carried and staged items move to the restaurant recovery inventory. Timed jobs finish normally and their output moves to recovery. The player can collect recovered items into the bag from Staff.
- Salary is charged every 1,200 ticks, scaled by level. Insufficient funds suspend the worker and trigger a retry after 20 ticks. Training requires completed-task experience and a ledger payment. Pausing freezes these timers.
- Worker positions and inventories are read for rendering. Worker sprites and cargo textures are disposed when staff are dismissed or the scene shuts down.

## State and future storage

src/models/index.ts defines the plain model and SaveSnapshot version 6. src/simulation/core/initial.ts constructs the restaurant, player, stations, empty roster and initial progression. Stable string IDs identify records. The player, employees and stations carry the restaurant ID. Progression lives inside the one-restaurant aggregate. Configuration types constrain starter items and station kinds. Startup checks validate integer balance, capacity, bounds and non-overlapping footprints, accessible standing tiles and inventory limits.

Simulation selectors are deeply read-only in TypeScript. Snapshot export uses structuredClone. Only plain versioned records, primitive values and arrays belong in saves. The sub-tick accumulator, subscriptions, textures, input, UI state and DOM objects are transient. The export is a foundation for future saves. There is no save reader or persistence yet. Before accepting external snapshots, validate the schema, references and invariants, then migrate and replace atomically.

## Module growth

| Timing | Add when used |
| --- | --- |
| 05-07 | src/simulation/employees, tasks and construction. Share station and transaction rules with manual actions. |
| 08 | src/simulation/progression and src/storage. Define a save repository and implement local IndexedDB with versioned migrations. |
| 09 | src/firebase as an optional adapter. Load only when configured, handle conflicts explicitly and preserve local access. |

The repository creates directories alongside the first working implementation. Future feature names above are design boundaries. No placeholder services or cloud packages are required.

Firebase authentication and Firestore are optional UI/persistence adapters in `firebase.ts`, `src/ui/AuthScreen.tsx` and `src/persistence/cloudRepository.ts`. They initialize only when all `VITE_FIREBASE_*` values are present. Email/password accounts store the requested username in both the Firebase Auth display name and the user save document. `firestore.rules` scopes reads and writes to the authenticated user ID. The auth gate never enters the simulation and the guest path keeps local IndexedDB play available without an account. Revision mismatches are reported without discarding the local save; conflict merge UI remains future work.

## Verification strategy

Vitest checks deterministic time, command atomicity, independent JSON-compatible snapshots, pause, HUD subscriptions, camera transforms, depth, movement inventory conservation, blocked jobs, upgrade effects, recovery and payment deduplication. Playwright serves the built files from disk through an intercepted test origin and rejects requests outside the allowed assets. A separate in-memory Vite fixture mounts and disposes the actual game repeatedly in a single document. This checks both production rendering and same-page lifecycle cleanup without exposing a test API in the application.

