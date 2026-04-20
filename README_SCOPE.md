# Warriors and Lords MVP - As-Is Scope

## Purpose

This document defines the current implemented scope of the game as it exists in the repository today. It is not a future design wishlist. It captures what is playable and wired end-to-end right now.

## Product State

Warriors and Lords is currently a session-backed browser RPG/management game where players:

- Create and grow a faction character.
- Earn and spend resources in a repeatable gameplay loop.
- Fight PvE and PvP encounters.
- Recruit and manage team members through wages and roles.
- Use a menu-driven interface to handle combat, economy, inventory, objectives, leaderboard, and logs.

## In-Scope Systems (Implemented)

### 1. Identity and Session

- Account registration with credentials.
- Login and logout flow.
- Session retrieval endpoint for restoring authenticated state.
- Game state endpoints protected for user-bound progression.

### 2. Character and Core Progression

- Character creation with:
  - Name
  - Faction selection
  - Base stat distribution
- Persistent character profile and server state refresh.
- Core progression actions:
  - Train
  - Work
  - Rest
  - Crime actions
  - PvE actions
  - PvP actions

### 3. Factions

- Faction selection during character creation.
- Gameplay-facing faction bonus messaging in UI.
- Faction identity carried in profile and leaderboard views.

### 4. Economy and Resources

- Gold/resource accumulation loop from gameplay actions.
- Job/profession behavior in progression logic.
- Shop economy:
  - Purchase items
  - Sell items
- Inventory/equipment values influence combat calculations.

### 5. Inventory and Equipment

- Inventory list with owned items.
- Equipment slots and equip/unequip behavior.
- Item stat effects flow into combat logic.
- Shop catalog available through game state.

### 6. Combat - PvE (Interactive Overlay)

- Dedicated combat overlay flow with phases.
- Combat setup includes terrain selection.
- Per-round player action selection:
  - Strike
  - Power Strike
  - Feint
  - Parry
  - Dodge
- Target zone selection:
  - Head
  - Torso
  - Arms
  - Legs
- Round resolution updates health/stamina and event output.
- End-of-combat reward/consequence handling.
- Yield/intimidation outcomes integrated into combat results.

### 7. Team Management and Recruitment

- Recruitable candidates generated in gameplay loops.
- Wage-based employment offers.
- Team roster tracking with assignment controls.
- Team member release/removal flow.
- Team role assignment (economy and training roles).

### 8. Team Member Lifecycle and Combat Participation

Each team member now has individual stats and state:

- Combat skill
- Worker skill
- Health and max health
- Status flags (active/wounded)
- Combat-ready toggle
- Training progress counters

Combat integration includes:

- Combat-ready military members can join PvE rounds as allies.
- Allies contribute damage.
- Enemies can target allies.
- Battle outcomes can wound or kill allies.
- Wounded members are unavailable until recovery timer completes.

Passive progression includes:

- Role-based stat growth over time.
- Worker output scaling with worker skill.
- Military training growth affecting combat capability.
- Automatic wounded recovery through passive ticks.

### 9. PvP and Competitive Layer

- Player challenge actions for PvP flow.
- PvP wins/losses tracked in player-facing data.
- Competitive data presented in leaderboard categories.

### 10. Daily Objectives and Eventing

- Daily objective generation and tracking.
- Objective progress and completion rewards.
- Event log stream for key player/system updates.

### 11. Leaderboards

- Leaderboard endpoint and UI views.
- Category switching (for example overall/PvP/economy).
- Periodic refresh in client.

### 12. UI and UX Structure

- Menu-driven single-view structure to reduce screen clutter.
- Left-column player stats card and navigation.
- Light visual theme with responsive behavior.
- Dedicated sections:
  - Operations
  - Team
  - Inventory
  - Objectives
  - PvP
  - Leaderboard
  - Event log

## Technical Scope (Implemented)

### Application Layer

- Next.js App Router application.
- API routes for auth and game actions.
- React client components for game UI and overlay workflows.

### State and Validation

- Zustand client store for session/game state and actions.
- Zod schemas validating action payloads.

### Domain Services

Service-oriented game logic in dedicated modules, including:

- Player service
- Economy service
- Combat service
- Interactive combat service
- Crime service
- Objective service

### Persistence

- Prisma ORM setup in repository.
- PostgreSQL support.
- Dockerized local stack for app + DB.

### Quality Gates

- Jest test suite for core service behavior.
- ESLint for static checks.
- Build validation through Next.js build pipeline.

## Explicitly Out of Scope (Current As-Is)

The following are not part of the current implemented MVP scope:

- Full city/nation claiming and governance loop.
- Naval/shipbuilding gameplay systems.
- Large-scale strategic warfare simulation.
- Deep religion/theology conflict systems.
- Fully dynamic world map territorial conquest system.
- Full production live-ops backend (season tooling, moderation tooling, analytics warehouse).

## Definition of As-Is Done for This Snapshot

The as-is scope is represented by the code currently in this repository and validated by:

- Lint passing.
- Tests passing.
- Production build passing.

Any item not implemented in code and not testable through current routes/UI is treated as out-of-scope for this as-is document.
