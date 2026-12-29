# Phase 09 handoff — shared station throughput and expansion pricing — 29 December 2026

- Prep tables, ovens and serving/reception counters now expose two worker lanes by default. Multiple production tasks can reserve the same station up to its worker capacity, share the prep and oven output buffers, and use separate reception shelf space. The player can still use a station while a lane remains available.
- Quantity orders now create one production task per remaining pizza, allowing multiple chefs to work through the same prep → oven → reception flow in parallel. Existing reservations, atomic transfers, cancellation recovery and fixed ticks remain authoritative in `src/simulation`.
- Each expansion compounds the captured Margherita menu price by 45%: 22 coins initially, 32 after the first expansion and 46 after the second. Orders retain the price captured when they are created, and the HUD, progress panel and build editor show the current menu price.
- `firebase.ts` remains unchanged by design. Firebase only transports versioned snapshots; station capacity and captured order prices remain plain simulation data and guest play still works without Firebase configuration.

Verification: `npm run typecheck`, `npm test` (54 tests), `npm run build` and `npm run test:e2e -- --trace=off --reporter=line` (14 Chromium tests) passed. The existing large lazy Phaser chunk warning remains. Chromium exercised the updated HUD, construction editor, workforce automation, local saves and mobile layouts; physical devices and other browsers remain unverified.

Decision: use a 45% compounded increase, the midpoint of the requested 40–50% range, and default two worker lanes without bumping the snapshot version. Older snapshots derive the same default capacity when the optional station field is absent. The next milestone remains cross-device Firebase conflict resolution and release playtesting.

# Phase 09 auth UX polish — 29 December 2026

- Guest sessions now expose a `Log in` button in the kitchen header. Opening it pauses input/gameplay and returns to the Firebase auth overlay.
- Sign-in/create-account switching now uses staggered form and submit-button transitions, with reduced-motion support.
- Reload and startup states use a branded Pizza Empire loader built from the existing local slice artwork; no new external assets were added.

Verification: the full Chromium suite passed 14 tests with tracing disabled after an interrupted-run artifact race was avoided. Typecheck, unit tests (51) and production build passed. Real external account creation and Firestore round-trip behavior were not executed to avoid creating external data.

# Phase 09 cloud profile and saves — 29 December 2026

- Added `CloudSaveRecord`, `SavePreferences` and `UserProfile` plain data contracts to `src/models/index.ts`; the Firestore document stores `userId`, `username`, schema/revision/timestamp metadata, the version 8 snapshot and preferences.
- Account creation writes the username/email profile document. Signed-in startup loads the newer cloud or local record, and autosave/new-game flows mirror validated snapshots to Firestore with a transaction-backed revision check.
- Added a logged-in profile section with username, email, total simulated time, derived empire level, balance, revenue, costs, profit, ledger entries, paid orders and cloud/local save status.
- Fresh accounts now create a complete initial Firestore save document immediately, and first sign-in opens animated `Play tutorial` and `Start game` choices. Profile closing uses an animated red close control.
- Added `firestore.rules` and linked it from `firebase.json`; Firestore must be enabled in the configured Firebase project before cloud round trips work. Guest play remains local when Firebase or Firestore is unavailable.

Verification: `npm run typecheck`, `npm test`, `npm run build` and `npx playwright test --trace=off --reporter=line` passed. The existing lazy Phaser bundle-size warning remains. No deployment or commit was performed. Cross-device conflict merge UI and a real Firebase round trip remain next validation work.

# Phase 09 handoff — Firebase email/password authentication — 29 December 2026

**Partial. Authentication and cloud saves are complete; cross-device conflict resolution remains next.**

- Added an optional Firebase Auth initialization that safely falls back when `VITE_FIREBASE_*` variables are absent.
- Added sign-in and create-account views. Creation accepts email, username and password, and stores the username as the Firebase profile display name.
- Added a guest continuation path, authenticated profile/sign-out control and a blocking auth overlay that preserves the existing local tutorial and IndexedDB save flow.
- Kept authentication in the UI adapter. The simulation, domain models and local save repository remain independent of Firebase.

## Verification

`npm run typecheck`, `npm test` (51 tests), `npm run build` and the Chromium browser checks passed for guest onboarding, pause/resume, resize, lifecycle cleanup, production, workforce, dining, construction and local-save flows. The existing lazy Phaser bundle-size warning remains. A real Firebase account creation/sign-in against the configured project was not executed to avoid creating external test data; the Firebase SDK calls are wired to the configured project.

## Decisions and limits

The auth gate is opt-in at runtime: all six `VITE_FIREBASE_*` values must be present. Guest play remains available even when Firebase is unavailable. The username is a Firebase profile display name, not a unique username record. Revision conflicts preserve the local save and report a retry state; merge UI remains future work. No deployment or commit was performed.

# Guest welcome screen — 28 December 2026

Added a responsive welcome card with original pizza artwork and a guest tutorial entry. Existing local saves and resumed games retain their previous behavior. Account login, signup and cloud synchronization remain unimplemented. No deployment was performed.

# Single-pizza expansion redesign — 28 December 2026

# Phase 09 handoff — Hosting preparation

**Partial.** Added static Firebase Hosting configuration for the Vite `dist` output and SPA fallback. The local `npm run hosting:check` command builds and verifies the configuration and entry assets. No credentials were read or changed, and no deployment was performed.

Cloud login and synchronization remain unimplemented. Local IndexedDB saves continue to work independently. The existing Phaser bundle-size warning remains.

---

# Phase 08 handoff — Progression, UI and Local Saves

**Complete. Next is Phase 09, optional Firebase sync and deployment.**

- Progress & saves opens a paused panel with milestones, statistics, the single-pizza menu, active orders, tutorial controls, settings and local save controls. Tutorial hints follow actual game progress and can be skipped or revisited.
- IndexedDB stores versioned snapshots with revision checks, timestamps and an atomic previous-save backup. Saves validate data, references, inventory, positions, routes and pizza identities. Schema 1 / snapshot 7 migrates to schema 2 / snapshot 8.
- Active jobs and reservations are preserved. Restored games pause until resumed. Autosave runs every 20 seconds when dirty and attempts a flush on visibility loss. Manual save, load and confirmed new game are available. Another tab changing the save blocks an overwrite.
- Mobile layouts use compact HUD panels, touch-sized controls, safe-area spacing, scrollable management panels and a repositioned joystick and action button. No audio or cloud services were added.

## Verification

Typecheck, production build, 51 unit tests and 13 Chromium tests passed. Tests cover migration, corruption and backup recovery, active-work continuation, autosave, new game and touch controls. Portrait and landscape layouts were checked in Chromium. The existing Phaser bundle warning remains. Physical devices and other browser engines remain untested.

## Decisions and limits

The single-pizza design remains in force. Saves are local to the browser origin and device. Visibility-change saving is best effort. The game does not promise an unload save or award offline earnings. Local play remains available if IndexedDB is unavailable, with an error shown in the save panel. No commit or deployment was performed.

---




# Phase 07 handoff — Construction and Expansion

**Complete. Next is Phase 08, Progression, Management UI and Local Saves.**

- Edit layout opens a paused construction editor with production, service, dining, decoration and structural catalogues. Select tiles on the isometric plan or use the row and column controls. Rotate with R, cancel previews, and confirm purchases or moves.
- Place and move prep tables, ovens, serving and pickup counters, pizza storage and packaging counters, seating, plants, lights, signs and partitions. Eligible empty objects can be sold. Existing essential stations can move and can be sold when a replacement remains.
- Floor expansion unlocks 10 × 10 after three paid orders and 12 × 12 after fifteen. Restaurant names, wall and floor palettes, and individual floor tiles are customizable. Decorations give a small capped demand bonus.
- Placement checks rotated footprints, interaction access, connected paths, active entities, ownership, funds and layout revision. Active jobs, occupied seating, reserved equipment and stored items block moves or sales. Staff replan routes after layout changes and can use new production stations.
- Main files are src/config/construction/catalogue.ts, src/simulation/construction/editor.ts, src/ui/BuildEditor.tsx and src/game/rendering/construction.ts. Snapshot version 8 adds editor data.

## Decisions and limits

The single-pizza redesign remains in force. Storage, packaging and pickup use the shared finished-pizza shelf and counter service behavior. Floor painting is nonblocking. Partitions are removable grid objects. The original decorative planters and exterior walls remain fixed. Construction pauses simulation time until Done. The previous quick expansion and table controls remain available.

## Verification

Typecheck and production build passed, along with 47 unit tests and 9 Chromium tests. Coverage includes the editor, rotation, invalid placements, connectivity, expansion, sales, active objects and autonomous service. The editor and rendered room were visually reviewed in Chromium. Vite still warns about the large Phaser chunk. Other browsers and physical devices remain untested.

Local persistence remains scheduled for Phase 08. No commit or deployment was performed.

---




The current direction replaces ingredient logistics and recipe variety with one pizza and a focus on expansion and automation. Earlier handoffs below describe the previous design.

## Implemented

- Manual prep, baking and service use one pizza without ingredient collection or restocking. Staff use the same production and service systems.
- Build & expand unlocks a 10 × 10 restaurant after three paid orders for 180 coins. Purchased dining tables can be placed, moved and sold. Commands check ownership, occupancy, access routes, layout revision and funds.
- Three paid automation upgrades increase staff movement and prep speed. Existing hiring, training, salaries, dining and cleaning remain available.
- The expanded room is rendered dynamically. Snapshot version is 7.

## Scope and decisions

The requested simplification takes precedence over the attached Phase 07 construction brief where they conflict. The current build provides one expandable location and table editing. The seven-level concept is a direction for future work. Delivery fleets, industrial machinery, multiple restaurants, regional management, franchises and global expansion are not implemented. Legacy ingredient data and some internal helpers remain for compatibility with the existing simulation structure; they are not exposed as playable stock management.

## Verification

Typecheck, production build, 39 unit tests and 8 Chromium tests passed. The expanded room and table placement were visually inspected in Chromium. The existing large Phaser bundle warning remains. Other browsers and physical devices were not tested.

Next, define and implement a persistent multi-location progression loop and local saves. No commit or deployment was performed.

---
# Phase 06 handoff - 28 December 2026

**Complete. Next is Phase 07, Construction and Expansion.**

- Two fixed dining tables support reservations, timed meals, payment and dirty-table cleaning. When tables are unavailable, guests use takeaway. Families can order two pizzas.
- Inventory workers buy low stock while preserving a 25-coin reserve. Waiters carry finished pizzas to tables and collect dining payments. Cleaners reset dirty tables. General workers assist with support tasks.
- Staff share the existing scheduler and ledger. Table reservations expire, interrupted cargo goes to recovery, and salaries suspend workers when funds run short.
- Kitchen shows dining status, a dismissible guide, milestone progress and restaurant performance.

## Verification

| Check | Result |
| --- | --- |
| Typecheck and production build | Passed. Existing Phaser bundle-size warning remains |
| Unit tests | 45 passed, including 16,000 simulated ticks of unattended mixed service |
| Chromium | 11 passed, including accelerated unattended dining and cleaning |
| Visual review | Inspected the room, tables and role sprites in Chromium |

Browser tests use a seeded milestone fixture and accelerated simulation. Physical devices and other browser engines remain untested. Tables are fixed, and dining guests order through the counter before moving to their table. No construction, deployment or commit was performed.

Phase 07 should add layout editing and expansion while preserving table access and active reservations.

---

# Phase 05 handoff - 28 December 2026

**Complete. Next is Phase 06, Dine-in and Full Human Automation.**

## Playable features

- Kitchen → Staff unlocks the chef after six paid orders and the cashier after hiring a chef. Hiring, training and salaries use the central ledger. The panel supports work areas, priorities and confirmed dismissal.
- The chef gathers ingredients, stages and processes them, loads the oven and shelves finished pizzas. The cashier accepts, serves shelved food and collects payment. Stock replenishment remains the player's responsibility.
- Workers appear in the room with role-specific artwork and visible cargo. They use fixed-tick movement and timed production.
- Shared resource claims prevent duplicate work and protect stations from conflicting manual actions. Interrupted tasks release claims and move carried or staged items to recovery. Existing timed jobs finish before their output is recovered.
- Salaries are charged every 60 simulated seconds at the role rate times level. Unpaid workers suspend and retry every simulated second. Staff training requires task experience and increases speed and carrying capacity.

## Implementation and decisions

| Area | Files |
| --- | --- |
| Roles and data | src/config/employees/index.ts, src/models/index.ts, src/simulation/core/initial.ts |
| Scheduling and recovery | src/simulation/workforce/scheduler.ts, claims.ts and management.ts |
| Shared actions | src/simulation/production/index.ts, orders/index.ts, core/interactions.ts and core/simulation.ts |
| Interface and visuals | src/ui/KitchenMenu.tsx, src/store/hud.ts, src/game/scenes/Kitchen.ts and src/game/rendering/chef.ts |
| Tests | tests/unit/workforce.test.ts, tests/browser/workforce.ts and preview.spec.ts |

Snapshot version 5 adds workforce state. There is still no persistent save reader. Production tasks conservatively reserve the store, prep table and oven for one pizza at a time, plus a shelf space and order. Multiple workers may be hired, but the single production line serializes chef work. Agents can pass through one another in transit. Manual service remains available when resources are free. These choices can be revisited when construction introduces more stations.

## Verification

| Check | Result |
| --- | --- |
| npm run typecheck | Passed |
| npm test | 43 passed in five files. Covers hiring, competing workers, manual cooperation, multi-pizza orders, blocked routes, dismissal, timed-job recovery, salaries and pause |
| npm run build | Passed. The existing lazy Phaser chunk warning remains at about 1.22 MB minified and 328 kB gzip |
| npm run test:e2e | Nine Chromium tests passed using the existing temporary browser cache. The workforce fixture starts at the unlock milestone and advances extra fixed ticks to verify visible cargo and autonomous payment |
| Visual inspection | Reviewed the rendered staff, cargo and room in Chromium |

The browser tests serve built files through local request interception. Physical devices, other browser engines and direct localhost navigation remain unverified. No commit or deployment was performed.

Phase 06 should add dine-in and the remaining human roles, including supply and cleaning. Preserve manual play and the current reservation and recovery behavior.

---

# Phase 04 handoff - 27 December 2026

**Complete. Next is Phase 05, Employee AI and Task Scheduling.**

## Player experience

- Guests walk from the welcome mat into a three-position FIFO queue. The panel shows requests, prices, patience and reputation. Regular guests come first. Office workers, families, premium guests and critics enter the mix as paid orders accumulate.
- Approach the counter and press E to accept the front order. Collect ingredients, prepare and bake as before. Return with the correct pizza, press E to serve and press E again to collect payment. A first Margherita pays 22 coins once. R shelves spare baked food for a later order.
- Refill stock beside Stock & upgrades shows the combined price before purchase. It brings dough, tomato sauce and cheese up to five each across storage, bag and prep. Starting from two of each, one click costs 21 coins and leaves 129. A full, unaffordable or stale request cannot partially charge or refill. Manual stock and free emergency recovery remain available.
- Patience expiry releases the guest's queue position and production allocations. Unserved food stays in place. Accurate service, waiting time and quality affect satisfaction, tips and reputation. Demand changes with time, reputation and progression.

## Files and decisions

| Area | Implementation |
| --- | --- |
| Navigation and customers | src/simulation/pathfinding/index.ts, src/simulation/customers/index.ts and src/config/customers/index.ts. Cached A* routes, seeded arrivals and a separate exit lane |
| Order fulfillment | src/simulation/orders/index.ts, src/simulation/core/interactions.ts and simulation.ts. Counter commands validate front order ID and range. Ledger credits use the order ID |
| Refill | src/config/economy/index.ts and src/simulation/economy/management.ts. Shared staples and a configurable five-unit target |
| Display | src/store/hud.ts, src/ui/App.tsx, KitchenMenu.tsx, style.css, src/game/scenes/Kitchen.ts, src/game/rendering/bridge.ts and guest.ts |
| Coverage | tests/unit/takeaway.test.ts, tests/unit/production.test.ts and tests/browser/preview.spec.ts |

Phase 04 supersedes unrestricted Phase 03 tutorial sales. Generic production stays available. Only the front ticket can be accepted. Guests request one pizza by default. The model and delivery tests support multiple units of the same recipe. Served guests wait for manual payment without timing out. A planter moved from (7,5) to (7,1) to clear the departure lane. The owner can walk through guests. Customer reservations apply to other customers. Snapshot version 4 adds customers, orders, route revision, seeded demand and reputation. No persistent saves existed to migrate.

## Verification

Phase 03 baseline passed type checks, 21 unit tests and seven Chromium tests. No dependencies were added.

| Command or check | Result |
| --- | --- |
| npm run typecheck | Passed |
| npm test | 33 passed in four files. Includes routing, revision changes, unreachable destinations, reservations, timeout, pause, production allocation, wrong food, multi-unit delivery, exactly-once payment, tips and atomic bulk restocking |
| npm run build | Passed. Vite still warns about the lazy Phaser bundle at approximately 1.21 MB minified and 327 kB gzip |
| npm run test:e2e | Eight Chromium tests passed. The service test accepts a real order before prep, verifies that serving leaves 150 coins, collects 22 and checks one receipt. Refill verified three totals of five, one receipt and a disabled repeat button |
| Visual inspection | Checked a full queue, counter approach, ticket layout and refill controls in desktop and phone-sized portrait and landscape Chromium views |

Playwright served built files through intercepted requests. Physical devices, other browser engines and direct localhost navigation were not tested. No deployment or commit. Phase 05 should reuse pathfinding, order IDs and production reservations for workers. Dine-in and construction remain future phases.

---

# Archived Phase 03 handoff - 26 December 2026

**Completed before customer service was introduced.**

## Playable now

- Choose Start tutorial. Follow the marker to the store, hold E to collect the recipe, then hold E at prep. The last drop consumes the ingredients once. Collect the base after 2 seconds, bake it for 4 seconds, collect the finished Margherita and sell it at the tutorial counter. Each collection, oven load and sale takes a separate press.
- The first Margherita credits 22 coins once and unlocks Extra Cheese. A new session has 150 coins and two starter recipes' worth of stock. Pepperoni, Paneer and Farmhouse vegetable unlock at two, three and four sales.
- Open Kitchen to choose a recipe, buy any of eight ingredients, upgrade movement, carrying, interaction speed or the oven, and review the ledger. The menu leaves production running. Pause, the guide and focus loss freeze gameplay. Current jobs keep their recipe and finish time after upgrades.
- A partial batch can wait on the prep table across trips. Reclaim staged units at prep and return raw ingredients at the store to switch recipes. Carried and staged ingredients reserve storage space. If the balance cannot cover the missing supplies for one Margherita, Stock offers a free refill of that deficit only.
- Each output shelf holds one item. Further completions wait in their slots until space opens. The HUD shows progress, shelf pressure, available stock, held items and the next action. Original pizza artwork, tray movement and oven effects respond to the simulation.

## Implementation map

| Area | Files |
| --- | --- |
| Recipes, starter stock, prices and upgrade levels | src/config/ingredients, recipes, economy, player.ts |
| Version 3 snapshot, commands and notifications | src/models/index.ts, src/simulation/core/initial.ts, interactions.ts, simulation.ts, src/events/bus.ts |
| Timed jobs, transfers and status | src/simulation/production/index.ts, src/simulation/inventory/index.ts |
| Purchases, upgrades, recovery and payment records | src/simulation/economy/management.ts and ledger.ts |
| Menu, HUD and world visuals | src/ui/App.tsx, KitchenMenu.tsx, style.css, src/store/hud.ts, src/game/scenes/Kitchen.ts, src/game/rendering/props.ts and bridge.ts |
| Coverage | tests/unit/production.test.ts, tests/unit/simulation.test.ts, tests/browser/preview.spec.ts |

## Verification on Windows

The Phase 02 baseline passed 13 unit and 6 Chromium tests. The final results below use the existing npm dependencies and lockfile.

| Check | Result |
| --- | --- |
| npm run typecheck | Passed under strict TypeScript |
| npm test | 21 tests passed in 3 files. Includes fixed timing without rendering, pause, ingredient conservation, multi-trip recipes, shelf blocking, concurrent baking, upgrade effects, recovery, rejected payments and deduplication after receipt eviction |
| npm run build | Passed. Vite still warns about the lazy Phaser chunk at 1.21 MB minified, 327 kB gzip |
| npm run test:e2e | 7 Chromium tests passed. Includes 150 to 172 coins with one receipt, a dough purchase, bag upgrade, Extra Cheese selection, touch controls, resize, pause, focus loss and same-document remount |
| Visual inspection | Checked the desktop kitchen and oven progress, landscape recipe selection and portrait upgrades using Chromium |

An early browser route ran into the end of the store when leaving prep. The corrected route steps clear of the prep table, then approaches the oven using visible prompts. Three consecutive full sale runs passed before the final suite. The browser fixture served the real build through intercepted local requests. Direct localhost navigation, other engines and physical mobile devices remain unverified. No commit or deployment.

## Decisions and limits

- Phase 03 replaces the practice-only store and inactive oven and counter. No other milestone conflicts were found. Recipes use a single prep step followed by a separate oven job. Stock is picked in recipe order. Quality is metadata and overcooking is off. Costs, durations, unlock thresholds and caps can be retuned in configuration.
- Snapshot version 3 adds production, ledger and upgrade state. No persistent saves exist to migrate. Reload starts over. Only the last 40 receipts are shown. Paid keys persist for the session independently of receipt eviction and grow with sales.
- Tutorial sales accept any baked pizza. Phase 04 must remove unrestricted sales, validate an active matching order at fulfillment, and pay once per order ID. Carry forward fixed ticks, inventory conservation, the ledger and recovery. Add autonomous arrivals, queues, patience and cancellation in that phase. Employees and construction remain later work.

---

# Archived Phase 02 handoff - 26 December 2026

**Completed before the Phase 03 tutorial.**

## What works

- Start practice, walk with WASD, arrows or a touch joystick, and zoom with the buttons or keyboard. The chef accelerates and brakes in fixed simulation ticks, slides along obstacles and stays inside Little Olive.
- Use E or the hand button near a highlighted station. Hold to repeat or disable repeat in Settings. Press R or select Return at the store to put one item back. The bag holds three units. The chef carries a visible tray and the HUD shows quantities.
- Six practice ingredients move between storage, the bag and the prep table. With empty hands, pick staged items back up from prep. The oven and counter explain that cooking and sales are unavailable. Coins remain at 150.
- The camera follows the interpolated chef. Separate furniture layers sort by footprint and soften only where they hide the chef. The floor includes an entrance mat and steps. The scene supports idle, walk, carry and interaction poses.
- Pause, guide, focus loss and visibility changes clear input. The joystick handles pointer cancellation. HUD updates reflect target, mode, feedback, inventory and elapsed seconds.

## Implementation map

| Area | Files |
| --- | --- |
| Layout and tuning | src/config/equipment/index.ts, src/config/player.ts |
| State and actions | src/models/index.ts, src/simulation/core/{initial,movement,simulation,interactions}.ts, src/simulation/inventory/index.ts |
| Controls and rendering | src/game/input/controls.ts, src/game/camera/projection.ts, src/game/scenes/Kitchen.ts and src/game/rendering |
| Interface | src/store/hud.ts, src/events/bus.ts, src/ui/App.tsx, src/ui/Joystick.tsx, src/ui/style.css |
| Checks | tests/unit/world.test.ts and tests/browser/preview.spec.ts alongside Phase 01 coverage |

## Verification

After reconnecting, four interrupted files contained null bytes. Reconstructed the equipment config, initial state, movement and inventory modules and updated the static renderer to use continuous positions. The final source, test and documentation scan found no null bytes. Existing dependencies and the lockfile were retained.

| Command or check | Result |
| --- | --- |
| npm ls --depth=0 | Pinned direct dependencies resolved |
| npm run typecheck | Passed, also included in the final build |
| npm test | 13 passed. Includes projection round trips, depth, collisions, acceleration, capacity, atomic transfer, cooldown, ownership by target and pause checks |
| npm run build | Passed. Vite warns about the lazy Phaser chunk at approximately 1.21 MB minified and 326 kB gzip |
| npm run test:e2e | 6 Chromium tests passed. Includes keyboard pickup and drop, full bag, paused guide, touch cancellation and pickup, zoom, blur, resize, reload and remount |
| Visual checks | Inspected desktop, portrait and landscape viewports, including a loaded tray and the chef behind equipment. Fixed the moving touch button and improved foreground readability |

The browser suite fulfills requests directly from dist. A guide-open comparison uses canvas pixels to exclude the dialog and focus ring. Physical mobile devices, other browser engines and direct localhost navigation were not verified. No deployment or Git commit.

## Decisions and limits

- Phase 01 described a fixed preview. The updated brief replaces that behavior with practice mode and preserves the start, pause and resume flow. Snapshot version 2 replaces the player tile with continuous position and adds inventory and station data. No persistent saves existed to migrate.
- The store starts with two units each of dough, sauce and cheese. The first stack is served first. A successful action sets an eight-tick cooldown. The entrance is a visual marker and walkable indoor tile. The owner cannot leave the map.
- The movement, capacity and interaction upgrade definitions are data only. No purchases, production, customers, employees or saving were added. Reload resets practice.
- Phase 03 should replace the practice transfers with ingredient costs, production timing, oven limits and a manual tutorial sale. Keep the command boundary, conservation tests and HUD controls.

---

## Archived Phase 01 handoff - 24 December 2026

Historical results before Phase 02.

The requested Windows project directory was empty. There was no prior milestone, package manager, Git repository or local documentation to reconcile. Created an npm project and lockfile in place. No repository initialization, commit or deployment was performed.

## Working now

- React and Tailwind controls over one Phaser canvas. Little Olive has a chef, four illustrated stations, 150 coins, three empty carrying slots and zero employees.
- Start, pause and resume the clock and idle animation. Opening the kitchen guide or hiding the tab pauses a running session. Fullscreen is available where supported.
- Strict TypeScript domain models, typed transitions, notifications, 20 Hz fixed ticks, read-only selectors, Zustand HUD updates and detached JSON-compatible snapshots.
- Local artwork, bundled fonts and license notices. No remote runtime assets, credentials, audio or cloud services.

## Entry points

| Area | Files |
| --- | --- |
| Setup | package.json, package-lock.json, tsconfig.json, vite.config.ts, playwright.config.ts |
| UI and HUD | src/main.tsx, src/ui/App.tsx, src/ui/style.css, src/store/hud.ts |
| Rendering | src/game/mount.ts, src/game/scenes/Kitchen.ts, src/game/rendering/bridge.ts and sibling drawing modules |
| Rules and data | src/models/index.ts, src/config, src/events/bus.ts, src/simulation/core |
| Verification | tests/unit/simulation.test.ts, tests/browser/preview.spec.ts, tests/browser/lifecycle.ts |

## Verification on Windows

Node 24.18.0 and npm 11.16.0. Direct versions were verified against npm metadata and installed with pinned versions. Phaser 3.90.0 uses the stable 3.x canvas API. React 19.3.1, Vite 8.4.6, TypeScript 7.1.2, Tailwind 4.3.5, Zustand 5.1.1, Vitest 5.1.2 and Playwright 1.66.1 were exercised together.

| Command or check | Observed result |
| --- | --- |
| npm ci --no-audit --no-fund | Clean lockfile installation succeeded |
| npm ls --depth=0 | All direct versions resolved |
| npm run typecheck | Passed |
| npm test | Six passing unit tests |
| npm run build | Passed. Vite reported a large lazy Phaser chunk, about 1.21 MB minified and 324 kB gzip |
| npm run test:e2e | Three Chromium tests passed after clean install. Controls, frozen frames, guide, resize, reload and three same-page mount cycles |
| Visual review | Inspected desktop and mobile portrait and landscape. Adjusted footer spacing, counter clearance and mobile branding |

## Limits and decisions

- The sandbox denied loopback connections even though the preview server started. Chromium loaded the exact built files through Playwright request interception instead. A direct HTTP visit to Vite, other browser engines and physical devices remain unverified.
- Tests here used writable temporary npm and browser caches. On a fresh machine install Chromium as described in README.md. The browser cache path is not hard-coded.
- The Phaser import is already lazy. Keep the bundle warning visible for later performance profiling.
- Feature directories are created with their first working modules. Future boundaries are listed in ARCHITECTURE.md. The working restaurant name is Little Olive. The starter grid, 20 Hz clock and six-order chef unlock target are reversible defaults.
- The static preview has no walking, gameplay interactions, cooking, sales, customers, employees in operation, construction or saves. Reloading resets it. The snapshot type is not a persistence implementation.

## Next acceptance target

Phase 02 should add forward and inverse projection tests, station footprints and interaction tiles, collision-safe movement, camera controls, visual depth, keyboard and touch input, contextual targeting and capacity-safe test pickup and drop. Preserve pause, responsive layout and clean disposal. Stop before production and customer AI.


