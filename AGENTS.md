<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Trello Workflow

When working in this repository, treat the `Development` Trello board as the planning source of truth for sprint work.

## Mandatory Gate

- Copilot must not write code, edit files, propose implementation steps, or start execution before it has read the `Development` Trello board for the current session.
- Copilot must identify the active sprint from `W&L Sprint Planning` before doing implementation work.
- Copilot must identify the selected execution card from `W&L Ready` or `W&L In Progress` before changing code.
- If Trello cannot be read, Copilot must stop and ask for direction instead of guessing the task.
- The only exception is if the user explicitly says to ignore Trello for the current task.

## Working Agreement

- Use the `W&L Sprint Planning` list to understand the current sprint sequence.
- Use `W&L Ready` as the active queue for work that is approved to start now.
- Use `W&L In Progress` only for cards that are actively being implemented.
- Use `W&L Review/QA` for work that is code-complete and awaiting verification.
- Use `W&L Done` only after code, tests, and validation are complete.

## Card Selection Rules

- The active sprint is the sprint currently being executed by the team, as defined by the sprint card and matching execution cards.
- Copilot must only select cards tagged with the active sprint prefix such as `[S1]`, `[S2]`, `[S3]`, or `[S4]`.
- If multiple cards are in `W&L Ready`, start with the smallest card that unblocks other cards.
- Treat `sign-off` cards as validation gates, not feature work.
- Copilot must not pull work from a future sprint, backlog item, or unrelated card while active sprint work remains.
- If the board contains mixed-sprint cards in `W&L Ready`, Copilot must ignore cards outside the active sprint unless the user explicitly reprioritizes them.

## Copilot Execution Rules

- At the start of implementation work, read the Trello board and restate which card is being executed.
- Restate the active sprint and the exact Trello card before making any code change.
- Convert the selected Trello card into the working todo/plan for the current task.
- Keep code changes scoped to the selected card unless a dependency forces a small adjacent fix.
- Do not expand scope into another sprint without explicit user approval.
- After implementation, validate with `npm run lint`, `npm test`, and `npm run build` when the card requires sign-off or affects shared logic.
- Do not mark Trello work as done unless the requested code change is actually implemented and validated.
- If the requested user task conflicts with the active sprint, ask whether to treat it as a reprioritization before coding.

## Sprint Discipline

- Current-session coding must stay inside the current sprint.
- Future sprint cards may be read for context, but not implemented early.
- Backlog grooming, sprint planning, and documentation updates may reference future sprints, but code changes may not.
- Bug fixes discovered while implementing a card should stay narrowly limited to what is required to complete the active sprint card safely.

## Naming Convention

- Sprint planning cards use the format `Sprint N: ...`.
- Execution cards use the format `[SN] ...`.
- Checklist cards use the format `Sprint N checklist`.
