# Enemy AI Lab

A Kiro Crew app that packages the five-agent workflow used to fix the enemies in Kiroman. It ships agents and a skill, and no backend or UI.

## Agents

| Agent | Job |
|---|---|
| `enemy-ai-lab--enemy-ai-coordinator` | Runs the pass in order, checks each result against test and evaluator output |
| `enemy-ai-lab--enemy-ai-quizer` | Writes repeatable maze scenarios (`tools/enemy-ai/quizer.ts`) |
| `enemy-ai-lab--enemy-ai-solver` | Shortest-path oracle and evaluator, ranks causes in `FINDINGS.md` |
| `enemy-ai-lab--enemy-ai-implementer` | Changes `core/` from the findings and re-measures |
| `enemy-ai-lab--enemy-ai-documenter` | Updates README, submission text and specs |

Skill: `enemy-ai-lab`, the procedure the coordinator follows.

## Install

```bash
kirocrew app install /path/to/kiroman-kiroween-hackathon/crew-app/enemy-ai-lab
kirocrew app enable enemy-ai-lab
```

Agent names carry the app's prefix once installed. Start a chat with `enemy-ai-lab--enemy-ai-coordinator` from the agent picker on a new chat, or from a terminal: `kirocrew chat --agent enemy-ai-lab--enemy-ai-coordinator --cwd <your game repo>`.

Kiro Crew asks you to trust a third-party app before it enables it. The app runs agents with file and shell tools, so read `agents/*.json` first.

## Result in Kiroman

On 3300 generated scenarios (seed 7), moves away from Kiro fell from 45.3% to 8.3%, and avoidable moves away from 19.1% to 0.8%. See `tools/enemy-ai/README.md` in the repository root.
