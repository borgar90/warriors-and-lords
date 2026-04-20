# Trello + Copilot Workflow

There is no special "definition code" that makes GitHub Copilot automatically adopt Trello cards as its internal todo list.

The reliable setup is:

1. Store the working agreement in `AGENTS.md`.
2. Start each coding session with a prompt that tells Copilot to read the `Development` Trello board.
3. Have Copilot translate the selected Trello card into its working plan before editing code.

## Recommended Prompt

Use this at the start of a coding session:

```text
Read the `Development` Trello board for Warriors & Lords.
Use `W&L Sprint Planning` to identify the sprint context and `W&L Ready` to identify the next approved task.
Pick the top relevant `[Sx]` card, summarize it as a short execution plan, move it to `W&L In Progress` if appropriate, implement it in the repo, validate the result, and then tell me what changed.
Do not work on cards outside the active sprint unless blocked.
```

## What This Gives You

- Trello stays the planning source of truth.
- Copilot uses the selected card as the task contract.
- The repo instructions in `AGENTS.md` keep the workflow consistent across sessions.

## What It Does Not Give You

- Automatic background sync from Trello into Copilot memory.
- Native Trello checklist control unless the connected tool exposes it.
- Permanent internal todos that survive outside the active conversation unless the agent reads Trello again.

## Best-Practice Setup

- Keep sprint cards in `W&L Sprint Planning`.
- Keep only currently approved implementation cards in `W&L Ready`.
- Keep execution cards small enough to be completed in one focused change set.
- Include validation cards such as lint/test/build sign-off.
- Prefix execution cards with sprint tags like `[S1]`, `[S2]`, `[S3]`, `[S4]`.

## Best-Practice Card Shape

Good card:

```text
[S2] Forbedre combat overlay valg og respons
```

Bad card:

```text
Fix combat and UI and auth and tests
```

## Optional Next Step

If you want stronger automation, create a small wrapper prompt or slash-command that always starts by:

1. Reading the Trello board
2. Selecting the top `W&L Ready` card
3. Turning that card into the active todo list
4. Moving the card through `In Progress` and `Review/QA`