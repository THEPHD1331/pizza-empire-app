# Ten-phase roadmap

## Phase 08 status

Progression UI, tutorial, mobile improvements and local saves are complete. Phase 09 is next and remains optional.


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
| 09 | Optional Firebase and deployment | Verify opt-in authentication, private save rules, conflict resolution and hosting configuration. Keep local play independent. |
| 10 | Playtesting, performance and release | Balance the economy, test extended autonomous play and mobile layouts, profile and verify the release checklist. |

See GAME_DESIGN.md for the A-E scope and full release criteria. A milestone does not imply public deployment.

