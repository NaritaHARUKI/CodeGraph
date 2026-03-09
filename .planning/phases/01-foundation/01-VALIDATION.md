---
phase: 1
slug: foundation
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-09
---

# Phase 1 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 4.0.18 |
| **Config file** | `vitest.config.ts` — Wave 0 installs |
| **Quick run command** | `npx vitest run --reporter=verbose` |
| **Full suite command** | `npx vitest run --testTimeout=30000` |
| **Estimated runtime** | ~30 seconds (full suite with integration tests) |

---

## Sampling Rate

- **After every task commit:** Run `npx vitest run tests/schema.test.ts tests/config.test.ts -x` (unit tests, <5s)
- **After every plan wave:** Run `npx vitest run --testTimeout=30000` (full suite including Neo4j integration)
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 30 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 01-01-01 | 01 | 0 | INIT-03 | unit | `npx vitest run tests/config.test.ts -x` | Wave 0 | ⬜ pending |
| 01-01-02 | 01 | 0 | GRPH-01 | unit | `npx vitest run tests/schema.test.ts -x` | Wave 0 | ⬜ pending |
| 01-01-03 | 01 | 0 | GRPH-02 | unit | `npx vitest run tests/schema.test.ts -x` | Wave 0 | ⬜ pending |
| 01-02-01 | 02 | 1 | INIT-01 | integration | `npx vitest run tests/init.test.ts -x` | Wave 0 | ⬜ pending |
| 01-02-02 | 02 | 1 | INIT-02 | unit | `npx vitest run tests/status.test.ts -x` | Wave 0 | ⬜ pending |
| 01-03-01 | 03 | 1 | GRPH-03 | integration | `npx vitest run tests/writer.test.ts -x` | Wave 0 | ⬜ pending |
| 01-04-01 | 04 | 2 | SYNC-04 | integration | `npx vitest run tests/ai-parser.test.ts -x` | Wave 0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `vitest.config.ts` — framework configuration
- [ ] `tests/schema.test.ts` — stubs for GRPH-01, GRPH-02: Zod enum validation
- [ ] `tests/config.test.ts` — stubs for INIT-03: config read/write, no-secrets assertion
- [ ] `tests/status.test.ts` — stubs for INIT-02: status command with mocked driver
- [ ] `tests/init.test.ts` — stubs for INIT-01: init command integration (requires Docker)
- [ ] `tests/writer.test.ts` — stubs for GRPH-03: MERGE idempotency (requires Neo4j)
- [ ] `tests/ai-parser.test.ts` — stubs for SYNC-04: parser output validation + determinism check
- [ ] Framework install: `npm install -D vitest @types/node` — no vitest detected in project

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| `codegraph init` pulls Docker image and starts container | INIT-01 | Requires Docker daemon running | Run `codegraph init` in a clean project directory, verify Neo4j container appears in `docker ps` |
| CLI spinner/color output renders correctly | INIT-01, INIT-02 | Visual verification | Run commands in terminal, confirm spinners animate and colors display |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
