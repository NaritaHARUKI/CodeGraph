---
phase: 04-mcp-server
plan: 01
subsystem: api
tags: [mcp, stdio, model-context-protocol, codegraph, impact-analysis, neo4j, vitest]

# Dependency graph
requires:
  - phase: 03-full-cli
    provides: "getImpact, nlQuery, syncProject core functions used as MCP tool handlers"
  - phase: 02-core-graph
    provides: "ImpactResult, NLQueryResult, SyncResult types and underlying Neo4j graph operations"
provides:
  - "MCP Server at dist/mcp-server.js exposing three tools via StdioServerTransport"
  - "formatImpactText, formatQueryText, formatSyncText formatting utilities"
  - ".mcp.json project-scoped Claude Code MCP registration"
  - "Dual-entry tsup build producing dist/index.js (CLI) and dist/mcp-server.js (MCP)"
affects: [ai-agents, claude-code-integration, future-mcp-tools]

# Tech tracking
tech-stack:
  added:
    - "@modelcontextprotocol/sdk v1.27.1 — MCP server framework with McpServer and StdioServerTransport"
  patterns:
    - "MCP adapter pattern: each tool handler calls the same core function as its CLI command counterpart"
    - "No console.log in MCP server — stdout is JSON-RPC channel, use console.error for logging"
    - "createServer() factory export pattern: enables unit testing without transport connection"
    - "tsup object entry format: { index: '...', 'mcp-server': '...' } for flat dist output"

key-files:
  created:
    - src/mcp/server.ts
    - .mcp.json
    - tests/mcp-server.test.ts
  modified:
    - tsup.config.ts
    - package.json

key-decisions:
  - "tsup object entry format over array: { index: ..., 'mcp-server': ... } produces dist/index.js and dist/mcp-server.js (flat), vs array entry which preserves src/ directory structure"
  - "createServer() factory for testability: McpServer tools cannot be inspected after registration, so format functions + factory export enable unit testing without transport"
  - "No onProgress callback for sync_codebase tool: MCP has no TTY, progress would be noise"

patterns-established:
  - "MCP tool handler pattern: try/catch returning { content: [{ type: 'text', text }] } with isError: true on errors"
  - "stdio-safe logging: console.error() only in MCP server, never console.log()"

requirements-completed: [AIML-01, AIML-02]

# Metrics
duration: 3min
completed: 2026-03-09
---

# Phase 4 Plan 01: MCP Server Summary

**McpServer wrapping CLI core as three stdio tools (get_impact_of_change, query_codebase, sync_codebase) via @modelcontextprotocol/sdk with .mcp.json project-scoped registration**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-09T09:44:48Z
- **Completed:** 2026-03-09T09:48:13Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments
- MCP Server at `src/mcp/server.ts` exposing three intent-named tools via StdioServerTransport
- Tool names exactly: `get_impact_of_change`, `query_codebase`, `sync_codebase` (AIML-02)
- Each tool handler calls its corresponding core function (getImpact, nlQuery, syncProject)
- `.mcp.json` at repo root for Claude Code project-scoped discovery
- Dual-entry tsup build producing `dist/index.js` (CLI) and `dist/mcp-server.js` (MCP)
- 8 new unit tests covering all format functions and module structure; 114 total tests passing

## Task Commits

Each task was committed atomically:

1. **[RED] Failing tests for MCP server** - `a6acdc4` (test)
2. **Task 1: MCP server implementation** - `7a41a3d` (feat)
3. **Task 2: .mcp.json and integration** - `8942407` (feat)

_Note: TDD tasks have separate RED (test) and GREEN (feat) commits_

## Files Created/Modified
- `src/mcp/server.ts` - MCP Server with three tools, format functions, createServer() factory
- `.mcp.json` - Project-scoped Claude Code MCP server registration
- `tests/mcp-server.test.ts` - Unit tests for format functions and module structure
- `tsup.config.ts` - Updated to dual-entry object format for flat dist output
- `package.json` - Added @modelcontextprotocol/sdk dependency and mcp script

## Decisions Made
- **tsup object entry format:** Used `{ index: 'src/cli/index.ts', 'mcp-server': 'src/mcp/server.ts' }` instead of array format. Array format preserves `src/` directory structure in dist (produces `dist/cli/index.js` and `dist/mcp/server.js`), which breaks the `.mcp.json` reference to `./dist/mcp-server.js`. Object format produces flat output.
- **createServer() factory:** McpServer does not expose a public tools registry after registration, so tests cannot assert "tool X is registered" directly. Exporting the format functions and a factory function enables full unit test coverage of all formatting logic.
- **No onProgress for sync tool:** MCP transport has no TTY — passing an onProgress callback would send progress messages nowhere useful.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed tsup entry format to produce flat dist output**
- **Found during:** Task 1 (after running `npm run build`)
- **Issue:** Plan specified entry as array `['src/cli/index.ts', 'src/mcp/server.ts']`. tsup preserves directory structure for array entries, producing `dist/cli/index.js` and `dist/mcp/server.js` instead of `dist/index.js` and `dist/mcp-server.js`. The `.mcp.json` reference to `./dist/mcp-server.js` would fail.
- **Fix:** Changed `entry` to object format: `{ index: 'src/cli/index.ts', 'mcp-server': 'src/mcp/server.ts' }` which produces the flat output specified in the plan.
- **Files modified:** tsup.config.ts
- **Verification:** `npm run build` confirmed `dist/index.js` and `dist/mcp-server.js` both exist at expected paths
- **Committed in:** 7a41a3d (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (Rule 1 — build output path bug)
**Impact on plan:** Essential fix — without it `.mcp.json` would reference a non-existent file. No scope creep.

## Issues Encountered
None beyond the tsup entry format deviation documented above.

## User Setup Required
None - no external service configuration required beyond having the MCP server built.

**To use:** After `npm run build`, Claude Code will auto-discover the server via `.mcp.json` when in the project directory. Run `claude mcp list` to verify.

## Next Phase Readiness
- CodeGraph v1 is complete. All four phases delivered: Foundation, Core Graph, Full CLI, MCP Server.
- The MCP server wraps all CLI functionality as tools accessible to AI agents in development sessions.
- No outstanding blockers.

---
*Phase: 04-mcp-server*
*Completed: 2026-03-09*

## Self-Check: PASSED

All files verified to exist. All commits verified in git log.
