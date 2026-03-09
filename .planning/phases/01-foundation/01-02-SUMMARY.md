---
phase: 01-foundation
plan: 02
subsystem: infra
tags: [dockerode, neo4j-driver, neo4j, docker, commander, ora, colima, constraints, schema]

# Dependency graph
requires:
  - phase: 01-01
    provides: CodeGraphConfig, writeConfig/readConfig, NODE_LABELS, Commander.js CLI entry

provides:
  - Docker container lifecycle management (checkDocker, startNeo4j, waitForNeo4j)
  - Neo4j driver singleton (getDriver, closeDriver)
  - Graph schema initialization (initSchema: 10 uniqueness constraints + 10 qualifiedName indexes)
  - codegraph init command with 5-stage spinner UI
  - Integration tests for init flow (config creation, constraints verification)
  - Integration tests for MERGE idempotency (GRPH-03)

affects:
  - 01-03 (AI parser writes nodes/edges via MERGE — backed by constraints from this plan)
  - all subsequent plans (use getDriver for all Neo4j operations)

# Tech tracking
tech-stack:
  added:
    - dockerode@4 context-aware socket detection via execa docker context inspect
    - neo4j-driver@6 executeQuery API (v6 pattern, not session-based)
    - ora@9 spinners for 5-stage init UI
  patterns:
    - writeConfig before initSchema in init command: config must exist before getDriver reads it
    - Docker context-aware socket: execa docker context inspect resolves Colima/Desktop sockets
    - getDriver singleton: reads .codegraph.json, fixed password not stored in config
    - initSchema: CREATE CONSTRAINT IF NOT EXISTS + CREATE INDEX IF NOT EXISTS (both idempotent)
    - Integration tests: skipIf Docker/Neo4j not reachable (checkDockerAvailable + checkNeo4jReachable)

key-files:
  created:
    - src/docker/manager.ts (checkDocker, startNeo4j, waitForNeo4j, NEO4J_PASSWORD)
    - src/neo4j/client.ts (getDriver, closeDriver — driver singleton)
    - src/neo4j/schema.ts (initSchema — 10 constraints + 10 indexes via executeQuery)
    - src/cli/commands/init.ts (makeInitCommand — 5-stage init with ora spinners)
    - tests/init.test.ts (integration: config creation + NODE_PROPERTY_UNIQUENESS constraints)
    - tests/writer.test.ts (integration: MERGE idempotency for nodes and relationships)
  modified:
    - src/cli/index.ts (added program.addCommand(makeInitCommand()))

key-decisions:
  - "writeConfig before initSchema: getDriver reads .codegraph.json which must exist before schema init runs"
  - "Docker context-aware socket: use execa docker context inspect rather than Dockerode.ping() to support Colima and non-default Docker contexts"
  - "Fixed Neo4j password codegraph-local: not stored in config file, hardcoded constant in v1"
  - "NODE_PROPERTY_UNIQUENESS constraint type: Neo4j 5 uses this type (not UNIQUENESS or NODE_UNIQUENESS)"

patterns-established:
  - "Init stage ordering: writeConfig before schema init — config file is a prerequisite for driver creation"
  - "Integration test guard: check both Docker availability (execa docker info) AND Neo4j reachability (verifyConnectivity) before running integration tests"
  - "Driver singleton closeDriver after initSchema in init command: prevents connection leak"

requirements-completed: [INIT-01, GRPH-03]

# Metrics
duration: 7min
completed: 2026-03-09
---

# Phase 1 Plan 02: Docker/Neo4j Infrastructure and codegraph init Summary

**Neo4j Community Edition running in Docker via codegraph init, with 10 uniqueness constraints backing MERGE idempotency and a context-aware Docker socket fix for Colima**

## Performance

- **Duration:** 7 min
- **Started:** 2026-03-09T07:12:59Z
- **Completed:** 2026-03-09T07:20:09Z
- **Tasks:** 2
- **Files modified:** 7 created, 1 modified

## Accomplishments

- Docker manager with context-aware socket detection (works with Colima, Docker Desktop, default daemon)
- Neo4j driver singleton reading .codegraph.json for connection settings, fixed password in v1
- 5-stage `codegraph init` command with ora spinners: Docker check, container start, connectivity wait, schema init, config write
- Graph schema: 10 uniqueness constraints (id) + 10 qualifiedName indexes via `CREATE CONSTRAINT IF NOT EXISTS`
- Integration tests for config creation, constraint verification (NODE_PROPERTY_UNIQUENESS), and MERGE idempotency

## Task Commits

Each task was committed atomically:

1. **Task 1: Docker manager and Neo4j client with driver singleton** - `01ab672` (feat)
2. **Task 2: Neo4j schema init, codegraph init command, and CLI wiring** - `faac5b9` (feat)

**Plan metadata:** (docs commit - created after self-check)

## Files Created/Modified

- `src/docker/manager.ts` - checkDocker (execa docker info), startNeo4j (create/start container), waitForNeo4j (poll verifyConnectivity)
- `src/neo4j/client.ts` - getDriver (singleton reading .codegraph.json), closeDriver
- `src/neo4j/schema.ts` - initSchema (10 CREATE CONSTRAINT + 10 CREATE INDEX via driver.executeQuery)
- `src/cli/commands/init.ts` - makeInitCommand with 5-stage ora spinner flow
- `src/cli/index.ts` - wired with program.addCommand(makeInitCommand())
- `tests/init.test.ts` - integration tests for .codegraph.json creation and uniqueness constraints
- `tests/writer.test.ts` - integration tests for MERGE idempotency (node and relationship)

## Decisions Made

- **writeConfig before initSchema**: `getDriver()` reads `.codegraph.json` to get connection URI. During init, this file doesn't exist until it's written. Reordered init command to write config before calling `initSchema()`.
- **Docker context-aware socket**: Dockerode's default `/var/run/docker.sock` doesn't work with Colima (which uses `~/.colima/default/docker.sock`). Fixed by using `execa('docker', ['info'])` for availability check and `docker context inspect` for socket resolution.
- **Fixed password not in config**: `codegraph-local` hardcoded as a constant per CONTEXT.md guidance; not in `.codegraph.json` which is designed to be committed.
- **NODE_PROPERTY_UNIQUENESS constraint type**: Neo4j 5 reports this type in `SHOW CONSTRAINTS` (not `UNIQUENESS` or `NODE_UNIQUENESS` which were older versions). Test filter updated accordingly.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed Docker socket incompatibility with Colima**
- **Found during:** Task 1 (Docker manager — `checkDocker` failing with ECONNREFUSED)
- **Issue:** Dockerode defaults to `/var/run/docker.sock` which symlinks to Docker Desktop socket (not running). Active Docker runtime is Colima at `~/.colima/default/docker.sock`.
- **Fix:** Changed `checkDocker()` to use `execa('docker', ['info'])` which respects Docker CLI context. Added `resolveDockerSocket()` to get context-specific socket path for Dockerode operations.
- **Files modified:** `src/docker/manager.ts`
- **Verification:** `codegraph init` Docker stage passes, all integration tests pass
- **Committed in:** faac5b9 (Task 2 commit)

**2. [Rule 1 - Bug] Fixed init command stage ordering: writeConfig before initSchema**
- **Found during:** Task 2 (integration test — `codegraph init` failed at schema init with "Config file not found")
- **Issue:** `initSchema()` calls `getDriver()` which calls `readConfig()` to find `.codegraph.json`. But `writeConfig()` was Stage 5 (after initSchema). Chicken-and-egg: schema init needs config that doesn't exist yet.
- **Fix:** Moved `writeConfig()` call to before `initSchema()` in the init command action. Config records defaults we already know, so writing it earlier is correct.
- **Files modified:** `src/cli/commands/init.ts`
- **Verification:** Integration test `creates .codegraph.json` passes. All 39 tests pass.
- **Committed in:** faac5b9 (Task 2 commit)

**3. [Rule 1 - Bug] Fixed integration test hook timeout in writer.test.ts**
- **Found during:** Task 2 (test run — beforeAll/afterAll hooks timing out even with describe.skipIf)
- **Issue:** vitest runs hooks even in `describe.skipIf` suites when the condition evaluates to true (Docker available but Neo4j not running). `beforeAll` tried to connect to Neo4j and timed out.
- **Fix:** Added `checkNeo4jReachable()` pre-check using `verifyConnectivity()`. Tests now skip if either Docker or Neo4j is not available. Also added explicit timeout params to beforeAll/afterAll.
- **Files modified:** `tests/writer.test.ts`
- **Verification:** Tests run clean with 2 passed (when Neo4j is up) or 2 skipped (when Neo4j is down)
- **Committed in:** faac5b9 (Task 2 commit)

**4. [Rule 1 - Bug] Fixed constraint type filter in init.test.ts**
- **Found during:** Task 2 (integration test — "expected 0 to be >= 10" for constraint count)
- **Issue:** Test filtered for `UNIQUENESS` or `NODE_UNIQUENESS` but Neo4j 5 reports `NODE_PROPERTY_UNIQUENESS`.
- **Fix:** Added `NODE_PROPERTY_UNIQUENESS` to the constraint type filter.
- **Files modified:** `tests/init.test.ts`
- **Verification:** `Neo4j has uniqueness constraints for all 10 node labels` test passes
- **Committed in:** faac5b9 (Task 2 commit)

---

**Total deviations:** 4 auto-fixed (all Rule 1 bugs)
**Impact on plan:** All fixes were correctness issues discovered during integration testing. No scope creep.

## Issues Encountered

- Neo4j constraint type changed from `UNIQUENESS` (Neo4j 4.x) to `NODE_PROPERTY_UNIQUENESS` (Neo4j 5.x). Affected test assertion filter.
- vitest `describe.skipIf` does not suppress hook execution — hooks run regardless of skip condition. Workaround: pre-check Neo4j reachability at module level.

## User Setup Required

None - Docker and Neo4j lifecycle fully managed by `codegraph init`.

## Next Phase Readiness

- `getDriver()` available for Plan 03 (AI parser) to write extracted graph nodes/edges
- Uniqueness constraints in place backing all MERGE operations (GRPH-03)
- `codegraph init` verified working end-to-end on development machine
- No blockers

---
*Phase: 01-foundation*
*Completed: 2026-03-09*

## Self-Check: PASSED

All key files verified present. Both task commits verified in git log.
- src/docker/manager.ts - FOUND
- src/neo4j/client.ts - FOUND
- src/neo4j/schema.ts - FOUND
- src/cli/commands/init.ts - FOUND
- src/cli/index.ts - FOUND
- tests/init.test.ts - FOUND
- tests/writer.test.ts - FOUND
- .planning/phases/01-foundation/01-02-SUMMARY.md - FOUND
- Commit 01ab672 - FOUND
- Commit faac5b9 - FOUND
