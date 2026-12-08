---
name: dmeet-feature
description: Take a new DMeet requirement from idea to working code in four steps. Research how Daily, Zoom and Google Meet do it (dmeet-researcher agent). Design it like an architect, with scaling and performance (dmeet-architect agent). Get the user's approval. Then build and test it (dmeet-implementer agent). Use whenever the user asks to add, implement or build a new feature or requirement in DMeet, not for bug fixes or small tweaks.
---

# A new DMeet feature: research, design, build

Run this from the main session: agents can't start other agents. Each step writes into one file, `docs/designs/<slug>.md`, so the next step and the user can read it.

## 0. Name it

Pick a short slug for the feature, for example `breakout-rooms` or `cloud-recording`. If `docs/designs/<slug>.md` already exists, read its `Status:` line and resume from the matching step:

| Status | Resume at |
|---|---|
| research | step 2 |
| design | step 3 |
| approved | step 4 |

## 1. Research: the `dmeet-researcher` agent

Give it the feature in the user's words, the slug, and anything the user said about scope.

It writes the Research section and returns the must-have list. Look over the result. If it's thin or uses no sources for one product, send it back with what's missing.

## 2. Design: the `dmeet-architect` agent

Give it the slug, plus any scope decisions the user made after the research. It writes the Design section: the options, a recommendation, scaling at 2, 50 and 500 people, a build plan and a test plan.

Check the design yourself before showing it:

- Does it follow the CLAUDE.md rules?
- Does it cite real code?
- Does the scaling table have real numbers?

If not, send it back.

## 3. Approval: the user

Show the user a short summary:

- what we'll build;
- the recommended option, and the one we turned down;
- the scaling verdict;
- the build steps;
- the open questions.

Link the design doc.

Ask with AskUserQuestion when an open question has clear choices. Wait for approval, then write the answers into the doc's Open questions and set `Status: approved`.

Skip the wait only when the user already said to go ahead without stopping, for example "just build it". Even then, write the recommendation into the doc.

## 4. Build: the `dmeet-implementer` agent

Give it the slug. It builds in layer order, runs typecheck, lint, format, unit tests, the rule checks and the browser tests, and updates features.md and plan.md.

If it stops because the design didn't match the code, bring that to the user, or to the architect if it's a design question. Then resume.

## 5. Report

Tell the user:

- what was built;
- the check results, with numbers;
- what differs from the design;
- anything left over.

Optionally run the `dmeet-review` skill on the feature. Don't commit, push or deploy unless asked.
