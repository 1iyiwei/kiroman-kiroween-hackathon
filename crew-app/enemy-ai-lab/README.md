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

Agent names carry the app's prefix once installed (`enemy-ai-lab--enemy-ai-coordinator` and so on). They are app agents, not Bots, so they are not in the Bot list and `kirocrew chat --agent` does not accept them. Start them from the command bar instead: press Cmd+K (Ctrl+K) and run one of these.

| Command | What it does |
|---|---|
| **Enemy AI Lab: re-measure enemy AI** | Asks for the game repository path, then the coordinator runs the evaluator and reports the numbers. Changes no file. |
| **Enemy AI Lab: run a full enemy-AI pass** | Asks what is wrong with the enemies, then the coordinator runs Quizer and Solver, Implementer and Documenter. Start it from a chat whose project is the game repository. |

Kiro Crew asks you to trust a third-party app before it enables it. The app runs agents with file and shell tools, so read `agents/*.json` first.

## Result in Kiroman

On 3300 generated scenarios (seed 7), moves away from Kiro fell from 45.3% to 8.3%, and avoidable moves away from 19.1% to 0.8%. See `tools/enemy-ai/README.md` in the repository root.
