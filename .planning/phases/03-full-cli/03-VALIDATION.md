---
phase: 3
slug: full-cli
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-09
---

# Phase 3 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest 4.0.18 (already installed) |
| **Config file** | `vitest.config.ts` (exists, `testTimeout: 30000`) |
| **Quick run command** | `npx vitest run tests/query.test.ts tests/dead-code.test.ts tests/check.test.ts tests/json-output.test.ts -x` |
| **Full suite command** | `npx vitest run --testTimeout=30000` |
| **Estimated runtime** | ~15 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npx vitest run tests/query.test.ts tests/dead-code.test.ts tests/check.test.ts tests/json-output.test.ts -x`
- **After every plan wave:** Run `npx vitest run --testTimeout=30000`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 15 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 03-01-01 | 01 | 0 | QURY-01 | unit stub | `npx vitest run tests/query.test.ts -x` | ❌ W0 | ⬜ pending |
| 03-01-02 | 01 | 0 | ADVN-01 | unit stub | `npx vitest run tests/json-output.test.ts -x` | ❌ W0 | ⬜ pending |
| 03-01-03 | 01 | 0 | ADVN-02 | unit stub | `npx vitest run tests/dead-code.test.ts -x` | ❌ W0 | ⬜ pending |
| 03-01-04 | 01 | 0 | ADVN-03 | unit stub | `npx vitest run tests/check.test.ts -x` | ❌ W0 | ⬜ pending |
| 03-02-01 | 02 | 1 | QURY-01 | unit | `npx vitest run tests/query.test.ts -x` | ❌ W0 | ⬜ pending |
| 03-03-01 | 03 | 1 | ADVN-01 | unit | `npx vitest run tests/json-output.test.ts -x` | ❌ W0 | ⬜ pending |
| 03-04-01 | 04 | 1 | ADVN-02 | unit | `npx vitest run tests/dead-code.test.ts -x` | ❌ W0 | ⬜ pending |
| 03-05-01 | 05 | 1 | ADVN-03 | unit | `npx vitest run tests/check.test.ts -x` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `tests/query.test.ts` — stubs for QURY-01: mock Claude CLI subprocess + mock Neo4j driver
- [ ] `tests/dead-code.test.ts` — stubs for ADVN-02: mock Neo4j returning nodes with various labels
- [ ] `tests/check.test.ts` — stubs for ADVN-03: unit test diffSnapshots() directly
- [ ] `tests/json-output.test.ts` — stubs for ADVN-01: test --json flag on all commands
- [ ] `src/core/query/nl-query.ts` — NL query core logic module
- [ ] `src/core/dead-code/query.ts` — zero in-degree Cypher query + label filter
- [ ] `src/core/check/snapshot.ts` — baseline read/write
- [ ] `src/core/check/diff.ts` — breaking change diff logic

*If none: "Existing infrastructure covers all phase requirements."*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| `codegraph query "show all endpoints"` returns meaningful output from live graph | QURY-01 | Requires live Claude CLI + Neo4j | Run against CodeGraph's own synced graph, verify output references actual graph nodes |
| `codegraph dead-code` output on real codebase | ADVN-02 | Need real graph data | Run on synced graph, verify listed nodes are genuinely unreferenced |
| `codegraph check` detects real breaking changes | ADVN-03 | Need baseline + graph modification | Save baseline, modify code, re-sync, run check, verify exit 1 |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 15s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
