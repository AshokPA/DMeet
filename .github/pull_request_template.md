## What and why

<!-- What changes, and the reason for it. Link the plan item or review finding (docs/plan.md, docs/review-*.md). -->

## Checks

- [ ] `npm run typecheck`, `npm run lint` and `npm run test:unit` pass
- [ ] Browser tests for the area I changed pass locally (`test:web`, `test:portal`, `test:e2e`)
- [ ] New user-visible text is in `en.json` and `ar.json`, and the layout works in Arabic (RTL)
- [ ] API change: contracts → API → api-client → apps, in that order; permissions checked in the API
- [ ] Protocol change: `protocol.ts` → server → SDK → `packages/core/README.md`
- [ ] The media server is called StreamHub everywhere I touched
- [ ] `docs/plan.md` Status and Decisions log updated if a feature landed
