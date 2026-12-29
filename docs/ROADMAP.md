# Ten-phase roadmap

## Phase 08 status

Progression UI, tutorial, mobile improvements and local saves are complete. Phase 09 authentication work is underway and remains optional.

## Phase 09 status

Firebase email/password authentication and versioned per-user Firestore saves are implemented as optional account features. Guest play remains available and local saves remain independent. Cloud writes use revision checks; a user-facing cross-device conflict merge flow remains pending.


## Phase 07 status

Construction and expansion are complete for the single-pizza design. The catalogue supports functional stations and seating, decorations, partitions, floor painting, two expansion purchases and restaurant customization. Phase 08 is next for progression UI and local saves.


## Revised direction

Prioritize a simple single-pizza loop, expansion and automation. Phase 07 currently delivers one room expansion, editable purchased dining tables and automation upgrades. The wider seven-stage empire progression remains planned. Earlier phase descriptions below reflect the original design.


Phases 01 through 06 are complete. Each phase must preserve working earlier flows, add focused tests and update the handoff.

| Phase | Deliverable | Exit check |
| --- | --- | --- |
| 01 | Foundation and architecture | A single resizable room renders. Start, pause, resume, deterministic ticks and teardown pass. |
| 02 | Player and isometric world | Walk with keyboard or touch, collide correctly, choose a station, transfer starter items and test capacity. Add projection inverses, camera and depth sorting. |
| 03 | Production and economy | Complete a manual tutorial sale. Verify ingredient conservation, timing, blocked output, prices, upgrades and ledger. |
| 04 | Customers and takeaway | Replace unrestricted tutorial sales with autonomous customers. Exercise paths, queues, patience, cancellations and single payments. |
| 05 | Employee AI and scheduling | Hire and assign a chef and cashier. Verify task claims, reservations, salary handling and recovery. |
| 06 | Dine-in and full human automation | Staff supply, service and cleaning. Keep a mixed shop operating without player actions. |
| **07 next** | **Construction and expansion** | Purchase, rotate, move and sell eligible objects. Reject inaccessible or occupied layouts atomically. |
| 08 | Progression, UI and local saves | Play through milestones, restore active work from versioned IndexedDB snapshots and handle invalid data. |
| **09 current** | **Optional Firebase and deployment** | Email/password authentication, guest fallback, per-user Firestore saves and private rules are complete. Cross-device conflict resolution and hosting deployment remain. |
| 10 | Playtesting, performance and release | Balance the economy, test extended autonomous play and mobile layouts, profile and verify the release checklist. |

See GAME_DESIGN.md for the A-E scope and full release criteria. A milestone does not imply public deployment.

