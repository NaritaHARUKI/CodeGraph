---
phase: 02-core-graph
verified: 2026-03-09T08:25:00Z
status: passed
score: 6/6 must-haves verified
re_verification: null
gaps: []
human_verification:
  - test: "Run codegraph sync on a real project with Neo4j running"
    expected: "All files are parsed, written to Neo4j, progress spinner shows filenames, and final summary prints scanned/parsed/skipped/deleted/errors"
    why_human: "Requires live Neo4j and Claude CLI subprocess; can't be verified without Docker"
  - test: "Run codegraph impact <symbol> after a real sync"
    expected: "Affected nodes grouped by type display as a chalk-colored tree with tree connectors and total count"
    why_human: "Requires live Neo4j with populated graph; visual chalk output cannot be verified programmatically"
  - test: "Delete a file and re-run codegraph sync"
    expected: "Orphaned nodes from the deleted file are removed from Neo4j; deleted count in summary is non-zero"
    why_human: "Requires live Neo4j to verify mark-and-sweep actually removes nodes"
---

# Phase 2: Core Graph Verification Report

**Phase Goal:** Users can sync their entire codebase into a graph and instantly see the full dependency chain affected by any change
**Verified:** 2026-03-09T08:25:00Z
**Status:** passed
**Re-verification:** No — initial verification

---

## Goal Achievement

### Observable Truths

| #   | Truth | Status | Evidence |
| --- | ----- | ------ | -------- |
| 1   | User runs `codegraph sync` and all project files are parsed and written to Neo4j as a connected graph | VERIFIED | `src/cli/commands/sync.ts` wires `makeSyncCommand()` calling `syncProject()`; `src/cli/index.ts` registers it; `node dist/index.js sync --help` outputs command |
| 2   | A second `codegraph sync` only re-parses files that changed since the last sync (incremental by file hash) | VERIFIED | `src/core/sync/pipeline.ts` queries stored `contentHash` on File node; skips file when `storedHash === newHash`; stamps `syncRunId` on unchanged nodes |
| 3   | After a file is deleted, re-running `codegraph sync` removes its orphaned nodes from the graph | VERIFIED | `src/core/sync/sweeper.ts` deletes nodes where `syncRunId <> $syncRunId OR syncRunId IS NULL`; `pipeline.ts` calls `sweepOrphans()` after all files; `result.deleted` returned in `SyncResult` |
| 4   | User runs `codegraph impact <symbol>` and sees all affected components grouped by type | VERIFIED | `src/cli/commands/impact.ts` exports `makeImpactCommand()` wired in `src/cli/index.ts`; `printImpactTree()` groups by label with chalk colors; `node dist/index.js impact --help` outputs command |
| 5   | Impact analysis traverses from DBColumn through JSONSchema through Endpoint through Test in a single query | VERIFIED | `src/core/impact/query.ts` uses `MATCH p = (start {id: $startId})-[*1..10]->(affected)` — single variable-length Cypher query; test asserts `[*1..10]` present in query string |
| 6   | Impact output displays as human-readable tree with depth levels and node types | VERIFIED | `printImpactTree()` groups by `label`, prints chalk-colored label headers, `├──`/`└──` tree connectors, and `Total affected: N` footer; 4 display tests confirm all behaviors |

**Score:** 6/6 truths verified

---

### Required Artifacts

| Artifact | Provides | Exists | Substantive | Wired | Status |
| -------- | -------- | ------ | ----------- | ----- | ------ |
| `src/core/sync/file-hash.ts` | SHA-256 content hash via `computeHash()` | Yes | Yes (11 lines, real `createHash('sha256')` implementation) | Yes (imported in `pipeline.ts`) | VERIFIED |
| `src/core/sync/sweeper.ts` | Mark-and-sweep orphan deletion via `sweepOrphans()` | Yes | Yes (39 lines, count-then-delete with fallback) | Yes (imported in `pipeline.ts`, called at end of sync loop) | VERIFIED |
| `src/core/sync/pipeline.ts` | Full sync orchestration via `syncProject()` + `SyncResult` | Yes | Yes (116 lines, full pipeline: fg discovery, hash check, parse, write, sweep) | Yes (imported and called in `sync.ts` command) | VERIFIED |
| `src/core/graph/writer.ts` | Extended `writeGraph()` with `WriteGraphOptions` (syncRunId, contentHash, filePath) | Yes | Yes (60 lines, stamps syncRunId on all MERGE nodes, creates File node when options provided, backward compatible) | Yes (called from `pipeline.ts` with options) | VERIFIED |
| `src/cli/commands/sync.ts` | `codegraph sync` Commander.js subcommand via `makeSyncCommand()` | Yes | Yes (51 lines, ora spinner, progress callback, result summary, error/exit handling) | Yes (imported and `program.addCommand(makeSyncCommand())` in `cli/index.ts`) | VERIFIED |
| `src/core/impact/query.ts` | Cypher variable-length traversal via `getImpact()`, `ImpactNode`, `ImpactResult` | Yes | Yes (72 lines, CONTAINS partial matching, `[*1..10]` traversal, `min(length(p))` depth, `Number()` bigint conversion) | Yes (imported in `impact.ts` command) | VERIFIED |
| `src/cli/commands/impact.ts` | `codegraph impact` CLI command via `makeImpactCommand()` and `printImpactTree()` | Yes | Yes (93 lines, LABEL_COLORS map, label-grouped tree display, graceful not-found/no-impact handling) | Yes (imported and `program.addCommand(makeImpactCommand())` in `cli/index.ts`) | VERIFIED |

---

### Key Link Verification

**Plan 01 (Sync Pipeline) — all links verified:**

| From | To | Via | Pattern Found | Status |
| ---- | -- | --- | ------------- | ------ |
| `src/core/sync/pipeline.ts` | `src/core/parser/ai-parser.ts` | `parseFile()` invocation | `parseFile(` on line 99 | WIRED |
| `src/core/sync/pipeline.ts` | `src/core/graph/writer.ts` | `writeGraph()` with syncRunId | `writeGraph(graphData, { syncRunId,` on line 107 | WIRED |
| `src/core/sync/pipeline.ts` | `src/core/sync/sweeper.ts` | `sweepOrphans()` after all files processed | `sweepOrphans(syncRunId, driver)` on line 113 | WIRED |
| `src/core/sync/pipeline.ts` | `src/core/sync/file-hash.ts` | `computeHash()` for change detection | `computeHash(content)` on line 65 | WIRED |
| `src/cli/commands/sync.ts` | `src/core/sync/pipeline.ts` | `syncProject()` call in command action | `syncProject(config,` on line 29 | WIRED |
| `src/cli/index.ts` | `src/cli/commands/sync.ts` | `program.addCommand(makeSyncCommand())` | `program.addCommand(makeSyncCommand())` on line 16 | WIRED |

**Plan 02 (Impact Analysis) — all links verified:**

| From | To | Via | Pattern Found | Status |
| ---- | -- | --- | ------------- | ------ |
| `src/core/impact/query.ts` | `src/neo4j/client.ts` | `getDriver()` for Neo4j connection | `getDriver()` on line 33 | WIRED |
| `src/cli/commands/impact.ts` | `src/core/impact/query.ts` | `getImpact(symbol)` call in command action | `getImpact(symbol)` on line 85 | WIRED |
| `src/cli/index.ts` | `src/cli/commands/impact.ts` | `program.addCommand(makeImpactCommand())` | `program.addCommand(makeImpactCommand())` on line 17 | WIRED |

---

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
| ----------- | ----------- | ----------- | ------ | -------- |
| SYNC-01 | 02-01-PLAN.md | User can run `codegraph sync` to parse all project files via AI and populate the Neo4j graph | SATISFIED | `pipeline.ts` discovers files via fast-glob, calls `parseFile()` for each, writes via `writeGraph()`; `sync.ts` command registered in CLI |
| SYNC-02 | 02-01-PLAN.md | Subsequent `codegraph sync` runs only re-parse changed files (incremental sync via file hash tracking) | SATISFIED | `pipeline.ts` queries `contentHash` on File node; skips if `storedHash === newHash`; stamps `syncRunId` on unchanged nodes; 9-test suite confirms incremental behavior |
| SYNC-03 | 02-01-PLAN.md | Sync correctly handles deleted files by removing orphaned nodes from the graph (mark-and-sweep) | SATISFIED | `sweeper.ts` deletes `syncRunId <> current OR IS NULL`; `pipeline.ts` calls `sweepOrphans()` after loop; `SyncResult.deleted` reports count |
| IMPT-01 | 02-02-PLAN.md | User can run `codegraph impact <symbol>` to see all affected nodes grouped by type | SATISFIED | `makeImpactCommand()` wired in CLI; `printImpactTree()` groups by label with LABEL_COLORS map; CLI responds to `impact --help` |
| IMPT-02 | 02-02-PLAN.md | Impact analysis traverses cross-layer dependencies (DBColumn → JSONSchema → Endpoint → Test) in a single query | SATISFIED | `getImpact()` uses single `MATCH p = (start)-[*1..10]->(affected)` query; traverses all outgoing edges regardless of type; test verifies `[*1..10]` in query string |
| IMPT-03 | 02-02-PLAN.md | Impact output displays as human-readable tree with depth levels and node types | SATISFIED | `printImpactTree()` prints label-grouped sections with `├──`/`└──` connectors; `depth` field present on `ImpactNode`; total count footer; 4 display tests all passing |

**Orphaned requirements check:** No requirement IDs mapped to Phase 2 in REQUIREMENTS.md that are absent from plan frontmatter. SYNC-01, SYNC-02, SYNC-03, IMPT-01, IMPT-02, IMPT-03 all accounted for.

---

### Anti-Patterns Found

No anti-patterns detected in any Phase 2 files. Scanned:
- `src/core/sync/file-hash.ts`
- `src/core/sync/sweeper.ts`
- `src/core/sync/pipeline.ts`
- `src/core/graph/writer.ts`
- `src/cli/commands/sync.ts`
- `src/core/impact/query.ts`
- `src/cli/commands/impact.ts`

No TODOs, FIXMEs, placeholder comments, empty returns, or stub implementations found.

---

### Test Results

**Phase 2 specific tests (27 tests):**
- `tests/sync-incremental.test.ts` — 10/10 passing (computeHash determinism, writeGraph syncRunId stamping, sweepOrphans count-then-delete)
- `tests/sync.test.ts` — 9/9 passing (full sync, incremental skip, hash change re-parse, sweepOrphans call, null parse error, SyncResult totals, readFile error, onProgress callback)
- `tests/impact.test.ts` — 4/4 passing (not-found, found with nodes, `[*1..10]` assertion, CONTAINS assertion)
- `tests/impact-display.test.ts` — 4/4 passing (no-node message, no-impact message, label grouping, total count)

**Full suite:** 79 passed, 2 skipped (skips are intentional — require live Docker/Neo4j, expected in CI). Zero regressions from Phase 1.

**Build:** `npx tsup` succeeds with no errors. Output: `dist/index.js` (20.74 KB ESM).

**CLI commands verified:**
- `node dist/index.js sync --help` — outputs description and options
- `node dist/index.js impact --help` — outputs description, `<symbol>` argument, and options
- `node dist/index.js --help` — lists all 4 commands: init, status, sync, impact

**Commits verified in git:**
- `0893154` — feat(02-01): sync core modules
- `16cfa50` — feat(02-01): sync pipeline and CLI command
- `81a1596` — feat(02-core-graph-02): impact query module and CLI command
- `de64b2b` — feat(02-core-graph-02): wire impact command into CLI

---

### Human Verification Required

#### 1. Full Sync Against Real Project

**Test:** Start Neo4j via `codegraph init`, then run `codegraph sync` in a real TypeScript project directory.
**Expected:** Spinner shows filenames as they are processed; final output shows non-zero scanned/parsed counts; Neo4j Browser confirms nodes and edges exist.
**Why human:** Requires live Docker, live Neo4j, and live Claude CLI subprocess invocations — none are available in automated testing.

#### 2. Incremental Sync Behavior

**Test:** Run `codegraph sync` twice in sequence without changing any files.
**Expected:** Second run shows `skipped = scanned`, `parsed = 0`, and executes noticeably faster than the first.
**Why human:** Verifying actual Neo4j File node hash comparison and skip logic requires a live database with real stored state.

#### 3. Orphan Sweep After File Deletion

**Test:** After a full sync, delete one source file, then run `codegraph sync` again.
**Expected:** Summary shows `deleted > 0`; Neo4j Browser confirms the deleted file's nodes are gone from the graph.
**Why human:** Requires live Neo4j to verify nodes are actually removed, not just counted.

#### 4. Impact Tree Visual Output

**Test:** After syncing a project with cross-layer dependencies, run `codegraph impact <symbol>`.
**Expected:** Colored tree displays in terminal with label sections (e.g., Endpoint in cyan, Test in green), tree connectors, and total count footer.
**Why human:** Chalk color output cannot be captured in unit tests; tree formatting requires a real terminal and populated graph.

---

### Gaps Summary

No gaps. All automated verifications passed.

---

_Verified: 2026-03-09T08:25:00Z_
_Verifier: Claude (gsd-verifier)_
