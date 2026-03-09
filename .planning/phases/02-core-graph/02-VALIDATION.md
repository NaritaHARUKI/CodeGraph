---
phase: 2
slug: core-graph
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-09
---

# Phase 2 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 4.0.18 (already installed) |
| **Config file** | `vitest.config.ts` (exists, `testTimeout: 30000`) |
| **Quick run command** | `npx vitest run tests/sync-incremental.test.ts tests/impact-display.test.ts -x` |
| **Full suite command** | `npx vitest run --testTimeout=30000` |
| **Estimated runtime** | ~15 seconds (unit), ~45 seconds (full with Neo4j) |

---

## Sampling Rate

- **After every task commit:** Run `npx vitest run tests/sync-incremental.test.ts tests/impact-display.test.ts -x`
- **After every plan wave:** Run `npx vitest run --testTimeout=30000`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 45 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 02-01-01 | 01 | 1 | SYNC-01 | integration | `npx vitest run tests/sync.test.ts -x` | ❌ W0 | ⬜ pending |
| 02-01-02 | 01 | 1 | SYNC-02 | unit | `npx vitest run tests/sync-incremental.test.ts -x` | ❌ W0 | ⬜ pending |
| 02-01-03 | 01 | 1 | SYNC-03 | integration | `npx vitest run tests/sync.test.ts -x` | ❌ W0 | ⬜ pending |
| 02-02-01 | 02 | 1 | IMPT-01 | integration | `npx vitest run tests/impact.test.ts -x` | ❌ W0 | ⬜ pending |
| 02-02-02 | 02 | 1 | IMPT-02 | integration | `npx vitest run tests/impact.test.ts -x` | ❌ W0 | ⬜ pending |
| 02-02-03 | 02 | 1 | IMPT-03 | unit | `npx vitest run tests/impact-display.test.ts -x` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `tests/sync.test.ts` — integration tests for SYNC-01, SYNC-03 (full sync, sweep)
- [ ] `tests/sync-incremental.test.ts` — unit tests for SYNC-02 (hash comparison, skip logic)
- [ ] `tests/impact.test.ts` — integration tests for IMPT-01, IMPT-02 (query traversal, multi-hop)
- [ ] `tests/impact-display.test.ts` — unit tests for IMPT-03 (printImpactTree formatting)

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| `codegraph sync` on real project | SYNC-01 | Requires actual AI parsing + Neo4j | Run `codegraph sync` on CodeGraph's own source |
| `codegraph impact` on real graph | IMPT-01 | Requires populated graph | After sync, run `codegraph impact <symbol>` |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 45s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
