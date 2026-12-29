# Pizza Empire

A local browser tycoon about growing and automating a pizza restaurant. Make one pizza, serve guests, hire staff and reinvest in space and automation. Ingredient purchases, restocking and recipe selection are no longer part of play.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. On Windows, use `npm.cmd` if PowerShell blocks npm scripts. The game runs without an account or external services.

## Play

Select **Start tutorial**. Move with WASD, arrow keys or the touch joystick. Use E or the action button at a highlighted station.

1. Accept an order at the counter.
2. Prepare pizza at the prep table, collect the base and bake it at the oven.
3. Collect the pizza, serve it and collect payment at the counter.
4. Open **Kitchen → Staff** after six paid orders to hire a chef and cashier. Waiters and cleaners unlock after eight orders. Staff earn experience and receive salaries.
5. Open **Edit layout** to pause play and place, rotate, move or sell equipment, seating and decorations. Structural controls expand the floor, change the name and palette, and paint tiles. Choose **Done** to resume. **Build & expand** also offers automation upgrades.

Guests can dine in or take away. Staff can operate the restaurant while you watch. Use the pause control or Escape to pause. The guide pauses play, and switching away from the game pauses it too. Open **Progress & saves** to view milestones, orders, statistics and settings, or to save, load and start a new game. Autosave runs about every 20 seconds during play. Reloading restores the local save paused. Saves remain in this browser on this device.

## Checks

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

See [game design](docs/GAME_DESIGN.md), [architecture](docs/ARCHITECTURE.md), [roadmap](docs/ROADMAP.md) and [progress](docs/PROGRESS.md) for the current scope. Art is original and the game is silent.

## Firebase Hosting preparation

The production build is configured for static Hosting through `firebase.json`. Run `npm run hosting:check` to build and verify the entry assets and SPA fallback configuration. This check runs locally and needs no Firebase credentials.

For a project you have explicitly chosen to publish, the Firebase CLI supports `firebase deploy --only hosting`. Review the selected project and generated `dist` before publishing. See [Firebase Hosting configuration](https://firebase.google.com/docs/hosting/full-config).

Account login and cloud saves are available when the `VITE_FIREBASE_*` variables are configured and Firestore is enabled. Players can sign in with email/password, create an account with email, username and password, or continue as a guest. Signed-in saves use the versioned model in `src/models/index.ts`; guests continue to use local IndexedDB saves.
