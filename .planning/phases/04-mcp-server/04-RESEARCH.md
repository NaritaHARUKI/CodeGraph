# Phase 4: MCP Server - Research

**Researched:** 2026-03-09
**Domain:** Model Context Protocol TypeScript SDK, StdioServerTransport, Claude Code project-scoped MCP configuration, tool naming for developer intent
**Confidence:** HIGH

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| AIML-01 | CodeGraph runs as an MCP Server, exposing impact/query/sync as tools for Claude Code | `@modelcontextprotocol/sdk` v1.27.1 `McpServer` + `StdioServerTransport` is the standard pattern for local Node.js MCP servers. A separate `src/mcp/server.ts` entry point wraps existing core functions (`getImpact`, `nlQuery`, `syncProject`). A `.mcp.json` at the repo root registers it for Claude Code project scope. |
| AIML-02 | MCP tool names reflect developer intent (e.g., `get_impact_of_change`, not `query_graph`) | MCP tool names are free-form strings passed to `server.registerTool()`. Naming them `get_impact_of_change`, `query_codebase`, and `sync_codebase` directly encodes developer intent, enabling Claude Code to select them organically when a change is made. |
</phase_requirements>

---

## Summary

Phase 4 wraps the existing CodeGraph CLI core functions into an MCP Server so Claude Code can invoke them as tools during a development session. The implementation surface is intentionally narrow: one new entry point (`src/mcp/server.ts`), three registered tools, one new tsup entry, and a `.mcp.json` config file at the repo root.

The core logic (Neo4j queries, sync pipeline, NL query) is already implemented and tested in prior phases. The MCP layer is purely an adapter — it connects Claude Code to that logic without duplicating it. Each tool handler calls the same function its CLI command calls (`getImpact`, `nlQuery`, `syncProject`), formats the result as plain text, and returns it to Claude Code via the MCP protocol.

The critical operational requirement for stdio transport is that `console.log()` is strictly forbidden in the server process. Stdout is the JSON-RPC channel. Any stray output corrupts the protocol and breaks the connection. All logging must go to `console.error()` (stderr). This is the most common pitfall when building stdio MCP servers.

**Primary recommendation:** Use `@modelcontextprotocol/sdk` v1.27.1 with `McpServer` + `StdioServerTransport`. Wrap `getImpact`, `nlQuery`, and `syncProject` directly. Register as a project-scoped stdio server via `.mcp.json`. Name tools from developer intent: `get_impact_of_change`, `query_codebase`, `sync_codebase`.

---

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@modelcontextprotocol/sdk` | 1.27.1 | MCP Server, tool registration, stdio transport | Official Anthropic TypeScript SDK for MCP. `McpServer` + `StdioServerTransport` is the canonical pattern for local Node.js tools used by Claude Code. |
| `zod` | 4.3.6 (already installed) | Tool input schema validation via MCP SDK | MCP SDK requires Zod for `inputSchema` in `registerTool()`. Already a project dependency. |

### Supporting (already installed — no new deps beyond MCP SDK)
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `execa` | 9.6.1 | Already used by `nlQuery` for Claude CLI subprocess | Carried through — `nlQuery` in the MCP tool calls the same code |
| `neo4j-driver` | 6.0.1 | Already used by `getImpact`, `syncProject`, `nlQuery` | Carried through — tool handlers call existing core functions |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `StdioServerTransport` | `StreamableHTTPServerTransport` | HTTP transport is for remote/cloud servers. Claude Code for local use requires stdio. SSE is deprecated as of 2025. Existing STATE.md decision: "StdioServerTransport only — SSE is deprecated for Claude Code local use" |
| Three separate tools | One generic `run_codegraph_command` tool | A single generic tool forces Claude to reason about internals. Three intent-named tools let Claude select organically based on context (e.g., sees a file change → calls `get_impact_of_change`). AIML-02 requires this. |
| New core logic in MCP handlers | Reusing existing core functions | Duplicating logic creates a test surface that diverges. Tool handlers MUST call the same functions the CLI calls. |

**Installation:**
```bash
npm install @modelcontextprotocol/sdk
```

---

## Architecture Patterns

### Recommended Project Structure (Phase 4 additions)
```
src/
├── cli/                          # unchanged
│   └── ...
├── core/                         # unchanged — tools call these directly
│   ├── impact/query.ts           # getImpact()
│   ├── query/nl-query.ts         # nlQuery()
│   └── sync/pipeline.ts          # syncProject()
└── mcp/
    └── server.ts                 # NEW: MCP Server entry point

dist/
├── index.js                      # existing CLI entry point (unchanged)
└── mcp-server.js                 # NEW: built by tsup, registered in .mcp.json

.mcp.json                         # NEW: project-scoped Claude Code registration
```

### Pattern 1: McpServer with registerTool and StdioServerTransport

**What:** Create an `McpServer` instance, register tools using `server.registerTool()`, connect to `StdioServerTransport`, and run. Each tool's `inputSchema` uses Zod objects. The handler returns `{ content: [{ type: 'text', text: '...' }] }`.

**When to use:** Any local MCP server consumed by Claude Code via stdio.

**Example (source: official MCP TypeScript docs, modelcontextprotocol.io):**
```typescript
// src/mcp/server.ts
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'

const server = new McpServer({
  name: 'codegraph',
  version: '0.1.0',
})

server.registerTool(
  'get_impact_of_change',
  {
    description: 'Find all code affected by a change to a symbol (function, column, schema, etc). Call this when you modify or are about to modify a code entity.',
    inputSchema: {
      symbol: z.string().describe('Symbol name or partial name (CONTAINS matching). E.g. "email", "getUserEndpoint"'),
    },
  },
  async ({ symbol }) => {
    const result = await getImpact(symbol)
    // format result as text
    return { content: [{ type: 'text', text: formatImpactText(result) }] }
  }
)

async function main() {
  const transport = new StdioServerTransport()
  await server.connect(transport)
  console.error('CodeGraph MCP Server running on stdio') // stderr is safe
}

main().catch((err) => {
  console.error('Fatal error:', err)
  process.exit(1)
})
```

### Pattern 2: Project-Scoped .mcp.json Registration

**What:** A `.mcp.json` file at the repo root registers the CodeGraph MCP server for all developers on the project via Claude Code's project scope.

**When to use:** Team-standard tooling that should be consistent for every developer working in the repo.

**Example:**
```json
{
  "mcpServers": {
    "codegraph": {
      "command": "node",
      "args": ["./dist/mcp-server.js"]
    }
  }
}
```

**CLI equivalent (how to add it):**
```bash
claude mcp add --scope project --transport stdio codegraph -- node ./dist/mcp-server.js
```

Claude Code generates or updates `.mcp.json` when this command is run. The file is committed to version control so all team members pick it up automatically.

### Pattern 3: tsup Multi-Entry Build

**What:** Add `src/mcp/server.ts` as a second tsup entry so it builds to `dist/mcp-server.js`. The existing CLI entry `src/cli/index.ts` stays as-is.

**When to use:** When a project has multiple runnable entry points with different purposes.

```typescript
// tsup.config.ts (updated)
import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/cli/index.ts', 'src/mcp/server.ts'],
  format: ['esm'],
  banner: {
    js: '#!/usr/bin/env node',
  },
  clean: true,
  dts: false,
  target: 'node20',
})
```

### Pattern 4: Tool Result Formatting for Text Output

**What:** MCP tools return `{ content: [{ type: 'text', text: string }] }`. The text should be human-readable and information-dense so Claude Code can parse it and reason about it.

**Format for `get_impact_of_change`:**
```
Impact of: <symbol>
Not found: true/false

Endpoint (2):
  - getUserEndpoint
  - updateUserEndpoint
Test (1):
  - testGetUser
Total affected: 3
```

**Format for `query_codebase`:**
```
Question: <question>
Cypher: MATCH (n:Endpoint) RETURN n.qualifiedName LIMIT 50

Results (2):
  getUserEndpoint
  updateUserEndpoint
```

**Format for `sync_codebase`:**
```
Sync complete.
Scanned: 45
Parsed:  3
Skipped: 42
Deleted: 0
Errors:  0
```

### Anti-Patterns to Avoid

- **`console.log()` in MCP server process:** Stdout is the JSON-RPC channel. Any `console.log()` corrupts the protocol. ONLY `console.error()` is safe in stdio MCP servers. This is the #1 pitfall.
- **Calling `process.exit()` from tool handlers:** Kills the MCP server process. Throw errors instead and let the SDK handle them.
- **Closing the Neo4j driver between tool calls:** The MCP server is a long-running process. Do NOT call `closeDriver()` after each tool invocation. The driver should stay open for the server's lifetime.
- **Importing CLI display functions (chalk, printImpactTree) in the MCP server:** The MCP server has no TTY. Use plain-text formatters, not chalk-colored output.
- **Relative paths in .mcp.json `args`:** The `node ./dist/mcp-server.js` path is relative to the project root. This works because Claude Code runs the command from the project directory. Alternatively, use absolute path via `${PWD}`.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| JSON-RPC protocol over stdin/stdout | Custom framing/parsing | `StdioServerTransport` from `@modelcontextprotocol/sdk` | MCP protocol has complex initialization handshake, capability negotiation, notification handling. The SDK handles all of it. |
| Tool schema serialization | Manual JSON Schema construction | Zod `inputSchema` in `registerTool()` | SDK converts Zod schemas to JSON Schema automatically. Same Zod already used elsewhere in the project. |
| Tool discovery/listing protocol | Custom `tools/list` handler | `server.registerTool()` | `McpServer` automatically handles `tools/list` requests based on registered tools. |
| Error response formatting | Custom error JSON | Throw `Error` in handler | SDK catches handler errors and returns properly formatted MCP error responses. |

**Key insight:** The MCP SDK makes the protocol invisible. The only application code needed is: create server, register tools with Zod schemas, write handlers that return `{ content: [{ type: 'text', text }] }`, connect transport.

---

## Common Pitfalls

### Pitfall 1: stdout Corruption from console.log()
**What goes wrong:** Any `console.log()` in the MCP server process writes to stdout, corrupting the JSON-RPC message stream. Claude Code sees malformed JSON and drops the connection silently.
**Why it happens:** Developers forget that in stdio transport, stdout is the protocol channel, not a logging channel.
**How to avoid:** Replace ALL `console.log()` with `console.error()` in `src/mcp/server.ts`. Add ESLint rule or comment warning at top of file. Audit imports — if imported modules call `console.log()`, that also corrupts. The existing sync pipeline has `console.warn()` calls which go to stderr (safe). Check for any `console.log()` in the call chain.
**Warning signs:** Claude Code shows "server disconnected" immediately after connecting, or tool calls return no response.

### Pitfall 2: closeDriver() in a Long-Running Process
**What goes wrong:** The CLI commands call `closeDriver()` in their `finally` blocks (correct for short-lived CLI processes). If the MCP tool handlers call these CLI command functions or call `closeDriver()` themselves, the Neo4j connection is torn down after the first tool call. Subsequent calls fail.
**Why it happens:** The MCP server is a daemon, not a one-shot process. Driver management assumptions from CLI commands don't apply.
**How to avoid:** Tool handlers call core functions directly (`getImpact`, `nlQuery`, `syncProject`), NOT the CLI command functions. Do NOT call `closeDriver()` anywhere in the MCP server. The driver singleton persists for the server's lifetime.
**Warning signs:** First tool call succeeds, second call fails with "driver closed" or Neo4j connection error.

### Pitfall 3: .mcp.json Not Being Found
**What goes wrong:** Claude Code doesn't pick up the MCP server because the file isn't at the project root or has wrong structure.
**Why it happens:** Wrong directory, wrong JSON key name, wrong scope interpretation.
**How to avoid:** File must be at the **repo root** (same level as `package.json`). JSON key is `mcpServers` (camelCase). Claude Code prompts for approval on first use of project-scoped servers (expected behavior). Verify with `claude mcp list` in the project directory.
**Warning signs:** Running `/mcp` in Claude Code shows no codegraph server.

### Pitfall 4: dist/mcp-server.js Not Built Before Claude Code Connects
**What goes wrong:** `.mcp.json` references `./dist/mcp-server.js` but it doesn't exist because `npm run build` hasn't been run.
**Why it happens:** The file is a build artifact, not source.
**How to avoid:** Document the setup requirement: users must run `npm run build` before the MCP server is available. Consider adding a `package.json` script `"mcp": "node dist/mcp-server.js"` as an alternative reference.
**Warning signs:** Claude Code logs show `ENOENT: no such file or directory dist/mcp-server.js`.

### Pitfall 5: MCP Server Process Inherits Wrong Working Directory
**What goes wrong:** The MCP server starts from a different directory, causing `readConfig()` (which reads `.codegraph.json`) to fail to find the config file.
**Why it happens:** Claude Code launches stdio MCP servers with the project root as `cwd`. This is correct behavior, but if the server changes directory internally it can break.
**How to avoid:** Do NOT change `process.cwd()` in the MCP server. The `readConfig()` function reads `.codegraph.json` from `process.cwd()`, which Claude Code sets to the project root. This is the expected behavior and should work correctly.

---

## Code Examples

Verified patterns from official sources (modelcontextprotocol.io TypeScript quickstart):

### Full McpServer Setup with StdioServerTransport
```typescript
// Source: modelcontextprotocol.io/docs/develop/build-server (TypeScript tab)
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'

const server = new McpServer({
  name: 'codegraph',
  version: '0.1.0',
})

// Register a tool
server.registerTool(
  'get_impact_of_change',
  {
    description: 'Find all code affected by a change to a symbol',
    inputSchema: {
      symbol: z.string().describe('Symbol name or partial name'),
    },
  },
  async ({ symbol }) => {
    // handler body
    return {
      content: [{ type: 'text', text: 'result text' }],
    }
  }
)

async function main() {
  const transport = new StdioServerTransport()
  await server.connect(transport)
  console.error('CodeGraph MCP Server running on stdio')
}

main().catch((err) => {
  console.error('Fatal error in main():', err)
  process.exit(1)
})
```

### Tool Handler Returning Structured Text
```typescript
// Pattern for converting ImpactResult to MCP text content
function formatImpactText(result: ImpactResult): string {
  if (!result.startNodeFound) {
    return `No node found matching: ${result.symbol}`
  }
  if (result.affected.length === 0) {
    return `No downstream impact found for: ${result.symbol}`
  }

  const grouped = new Map<string, ImpactNode[]>()
  for (const node of result.affected) {
    const group = grouped.get(node.label) ?? []
    group.push(node)
    grouped.set(node.label, group)
  }

  const lines: string[] = [`Impact of: ${result.symbol}`, '']
  for (const [label, nodes] of grouped) {
    lines.push(`${label} (${nodes.length}):`)
    for (const node of nodes) {
      lines.push(`  - ${node.qualifiedName}`)
    }
  }
  lines.push(`\nTotal affected: ${result.affected.length}`)
  return lines.join('\n')
}
```

### .mcp.json Project-Scoped Configuration
```json
{
  "mcpServers": {
    "codegraph": {
      "command": "node",
      "args": ["./dist/mcp-server.js"]
    }
  }
}
```

### tsup Multi-Entry Configuration
```typescript
// tsup.config.ts (updated for Phase 4)
import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/cli/index.ts', 'src/mcp/server.ts'],
  format: ['esm'],
  banner: {
    js: '#!/usr/bin/env node',
  },
  clean: true,
  dts: false,
  target: 'node20',
})
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| SSE transport for local tools | `StdioServerTransport` for local, HTTP for remote | 2025 | SSE deprecated for local Claude Code use. Already captured in STATE.md decision. Use stdio only. |
| `server.tool()` method (old SDK) | `server.registerTool()` (SDK 1.x) | SDK 1.0 | `registerTool` is the current method name in `@modelcontextprotocol/sdk` 1.x. Earlier tutorials may show `server.tool()`. |
| `claude_desktop_config.json` | `.mcp.json` project-scoped file | Claude Code 2025 | Project-scoped config via `.mcp.json` at repo root — checked into version control, shared with team. `claude_desktop_config.json` is for Claude Desktop (different product). |

**Deprecated/outdated:**
- SSE transport (`@modelcontextprotocol/sdk/server/sse.js`): deprecated in Claude Code context, use stdio for local servers
- Global Claude Desktop config for project tools: use `.mcp.json` project scope instead

---

## Open Questions

1. **Neo4j availability check in MCP server startup**
   - What we know: The CLI commands read `.codegraph.json` for Neo4j connection via `getDriver()`. If Neo4j isn't running, the first tool call will fail.
   - What's unclear: Whether to pre-check Neo4j connectivity at server start or fail gracefully per-call.
   - Recommendation: Fail gracefully per tool call with a clear error message ("Neo4j not running. Run `codegraph init` first."). Do not block server startup on Neo4j availability — the MCP server should start even when Neo4j is temporarily unavailable.

2. **Tool description quality for organic selection**
   - What we know: The success criterion requires Claude Code to call `get_impact_of_change` "organically when a change is made" without being prompted.
   - What's unclear: Whether tool descriptions alone are sufficient or if a server-level description/instruction is needed.
   - Recommendation: Write tool descriptions that include the trigger context. Example for `get_impact_of_change`: "Find all code components affected by a change to a code symbol. Call this when you modify or are about to modify a function, database column, JSON schema field, or any other code entity to understand the blast radius before making changes." This gives Claude Code enough context to select the tool proactively.

---

## Validation Architecture

### Test Framework
| Property | Value |
|----------|-------|
| Framework | Vitest 4.x |
| Config file | `vitest.config.ts` (exists) |
| Quick run command | `npm test -- --reporter=verbose tests/mcp-server.test.ts` |
| Full suite command | `npm test` |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| AIML-01 | McpServer registers three tools | unit | `npm test -- tests/mcp-server.test.ts` | ❌ Wave 0 |
| AIML-01 | `get_impact_of_change` tool calls `getImpact()` and returns text | unit | `npm test -- tests/mcp-server.test.ts` | ❌ Wave 0 |
| AIML-01 | `sync_codebase` tool calls `syncProject()` and returns text | unit | `npm test -- tests/mcp-server.test.ts` | ❌ Wave 0 |
| AIML-01 | `query_codebase` tool calls `nlQuery()` and returns text | unit | `npm test -- tests/mcp-server.test.ts` | ❌ Wave 0 |
| AIML-01 | `.mcp.json` exists at repo root with correct structure | manual | verify file content | ❌ Wave 0 |
| AIML-02 | Tool names are `get_impact_of_change`, `query_codebase`, `sync_codebase` | unit | `npm test -- tests/mcp-server.test.ts` | ❌ Wave 0 |

**Note on AIML-01 end-to-end (organic selection):** The success criterion "Claude Code invokes `get_impact_of_change` without being explicitly prompted" is behavioral, not unit-testable. It is validated manually by running Claude Code in the project and observing tool invocation. This is a manual verification step, not automated.

### Sampling Rate
- **Per task commit:** `npm test -- tests/mcp-server.test.ts`
- **Per wave merge:** `npm test`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `tests/mcp-server.test.ts` — covers AIML-01 (tool registration, handler invocations) and AIML-02 (tool names)
- [ ] No new framework install needed (Vitest already installed)

*(All other test infrastructure exists from prior phases.)*

---

## Sources

### Primary (HIGH confidence)
- `modelcontextprotocol.io/docs/develop/build-server` (TypeScript tab) — McpServer setup, StdioServerTransport, registerTool API, tool return format, stdout prohibition
- `code.claude.com/docs/en/mcp` — .mcp.json project scope format, `claude mcp add --scope project`, how Claude Code discovers and connects to local stdio servers
- `npm show @modelcontextprotocol/sdk version` — confirmed current version 1.27.1

### Secondary (MEDIUM confidence)
- WebSearch: `@modelcontextprotocol/sdk npm 2026 McpServer registerTool` — confirmed `registerTool` is current API (not `server.tool()`), Zod used for `inputSchema`
- WebSearch: `Claude Code project-scoped MCP configuration .mcp.json 2025 2026` — confirmed `.mcp.json` format, scope hierarchy (local/project/user), team sharing via version control

### Tertiary (LOW confidence)
- None — all critical claims verified with official sources

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — npm confirmed version 1.27.1; official docs confirm McpServer + StdioServerTransport API
- Architecture: HIGH — patterns taken directly from official TypeScript quickstart; .mcp.json format confirmed from Claude Code docs
- Pitfalls: HIGH — stdout corruption is documented officially; other pitfalls derived from direct analysis of existing codebase patterns (closeDriver in CLI commands)

**Research date:** 2026-03-09
**Valid until:** 2026-06-09 (MCP SDK is stable; Claude Code config format is stable)
