# Warriors and Lords MVP

Warriors and Lords is a browser-based faction RPG management game with combat, economy, recruitment, team management, PvP, and progression systems.

This repository contains the current playable MVP implementation.

## Documentation

- As-is detailed scope: [README_SCOPE.md](README_SCOPE.md)
- Short synopsis: [README_SYNOPSIS.md](README_SYNOPSIS.md)

## Current Feature Snapshot

- Account registration, login, logout, and authenticated session loading.
- Character creation with faction choice and stat allocation.
- Core progression loop: work, train, rest, crime, PvE, and PvP challenge actions.
- Faction-oriented gameplay with visible faction bonuses.
- Interactive PvE combat overlay with terrain, action selection, and target zones.
- Intimidation/yield behavior in combat outcomes.
- Team system with wage-based hiring, role assignment, release, and roster management.
- Team member combat integration with individual stats, injuries, recovery, and death risk.
- Passive economy and role-based growth for assigned team members.
- Inventory, equipment, shop purchases, and sell flow.
- Daily objectives and leaderboard views.
- Event log and menu-driven dashboard UI.

## Tech Stack

- Next.js 16 (App Router)
- React 19 + TypeScript
- Zustand state management
- Zod request validation
- Prisma + PostgreSQL
- Jest for tests
- ESLint for linting
- Docker Compose for local app + database stack

## Local Development

### Prerequisites

- Node.js 20+
- npm
- Docker Desktop (optional, for containerized run)

### Install

```bash
npm install
```

### Run in development mode

```bash
npm run dev
```

App URL: http://localhost:3000

### Run with Docker (app + PostgreSQL)

```bash
npm run docker:up
```

Stop and clean volumes:

```bash
npm run docker:down
```

### Validate locally

```bash
npm run lint
npm test
npm run build
```

## Useful Scripts

- `npm run dev`
- `npm run build`
- `npm run start`
- `npm run lint`
- `npm test`
- `npm run test:coverage`
- `npm run db:generate`
- `npm run db:push`
- `npm run docker:up`
- `npm run docker:down`

## API Surface (High Level)

- Auth routes: register, login, logout, session.
- Game routes: create game profile, run game actions, fetch state, fetch leaderboard.

## Status

The project is actively evolving. The detailed as-is scope document is the source of truth for what is implemented right now.
