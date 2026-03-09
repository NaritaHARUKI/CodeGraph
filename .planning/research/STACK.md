# Stack Research

**Domain:** AI-native code analysis graph framework (TypeScript CLI + Neo4j + MCP Server)
**Researched:** 2026-03-09
**Confidence:** HIGH (versions verified against npm registry; patterns verified against official docs)

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended |
|------------|---------|---------|-----------------|
| TypeScript | 5.9.3 | Language for all source | ES2022+ features, strict mode, decorators; Node 18+ required by neo4j-driver means modern TS features are safe. Use `strict: true` — no exceptions. |
| Node.js | 20 LTS | Runtime | neo4j-driver requires Node 18+; Node 20 is current LTS with full ESM support, active until 2026-04-30. |
| Commander.js | 14.0.3 | CLI command routing | Zero dependencies, ~25ms startup overhead (oclif adds 70-100ms which degrades shell script usage). 500M weekly downloads. First-class TypeScript types. |
| neo4j-driver | 6.0.1 | Neo4j Bolt connection | Official Neo4j driver. v6.x supports Neo4j 4.4, 5.x, and 2025.x. No monthly cadence — stable API. Built-in TypeScript types. |
| @modelcontextprotocol/sdk | 1.27.1 | MCP Server implementation | Official Anthropic SDK. Provides McpServer, StdioServerTransport, tool/resource/prompt registration. v2 is pre-alpha — stick with v1.x. |
| @anthropic-ai/sdk | 0.78.0 | Claude API calls for AI parsing | Official SDK for invoking Claude for structured code extraction. Supports tool_use and structured outputs (beta: `structured-outputs-2025-11-13`). |
| Zod | 4.3.6 | Schema validation and inference | Required peer dep of @modelcontextprotocol/sdk. v4 is 14x faster than v3. Use for all graph node/edge type definitions and AI output validation. |
| tsup | 8.5.1 | TypeScript bundler / build | esbuild-backed; emits CJS + ESM + .d.ts simultaneously. Handles the `bin` entrypoint for global `npm install -g`. Zero-config for 95% of cases. |
| Docker (via dockerode) | 4.0.9 | Programmatic Neo4j container lifecycle | `codegraph init` spins up and `codegraph stop` tears down Neo4j. dockerode exposes Docker Remote API over Unix socket — no shell exec required. |

### Supporting Libraries

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| tsx | 4.21.0 | TypeScript execution (dev) | Run `.ts` files directly in development without pre-build step. Use in `package.json scripts` and watch mode. Do NOT ship to users. |
| ora | 9.3.0 | CLI spinner / progress | Long-running operations: AI parsing, Neo4j sync. Disables automatically when stdout is not a TTY (piped output). |
| chalk | 5.6.2 | Terminal color output | Impact analysis results, error messages, status indicators. v5 is pure ESM — ensure tsup output is ESM or pin to chalk@4 (CJS). |
| conf | 15.1.0 | Persistent config storage | Store Neo4j connection details, API preferences, project root paths. Atomic writes — no corruption on crash. Replaces hand-rolled JSON config. |
| pino | 10.3.1 | Structured JSON logging | Diagnostic/debug logging. 5x faster than Winston. Never log to stdout in MCP Server mode (corrupts stdio JSON-RPC stream); route to stderr or a file. |
| dotenv | 17.3.1 | Environment variable loading | Load `ANTHROPIC_API_KEY`, `NEO4J_URI`, `NEO4J_PASSWORD` from `.env`. Use only in CLI mode — MCP Server reads from env directly. |
| execa | 9.6.1 | Shell command execution | Fallback for Docker Compose YAML operations that dockerode-compose doesn't handle. Typed, promise-based, cross-platform. |
| vitest | 4.0.18 | Unit + integration testing | Native TypeScript, no compilation step, watch mode. Use for Neo4j query logic, AI output parsers, and graph traversal functions. |
| @types/node | 25.3.5 | Node.js type definitions | Required for fs, path, process, child_process. Always keep in sync with Node.js LTS version. |

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| TypeScript 5.9.3 | Type checking | Run `tsc --noEmit` in CI; tsup handles compilation for output. |
| tsup 8.5.1 | Build / bundle | Config: `entry: ['src/cli.ts', 'src/mcp.ts']`, `format: ['cjs', 'esm']`, `dts: true`. Two entrypoints: CLI and MCP Server. |
| tsx 4.21.0 | Dev execution | `tsx watch src/cli.ts` for development. Never bundle tsx into production output. |
| vitest 4.0.18 | Testing | `vitest run` in CI; `vitest watch` in dev. Use `--testTimeout=30000` for Neo4j integration tests. |
| ESLint + @typescript-eslint | Linting | Enforce `no-console` in MCP Server code (stdout corruption risk). |
| publint | Pre-publish validation | Run `npx publint` before publishing to npm to catch ESM/CJS package.json issues. |

## Installation

```bash
# Core runtime dependencies
npm install neo4j-driver @modelcontextprotocol/sdk @anthropic-ai/sdk zod commander dockerode

# CLI UX dependencies
npm install ora chalk conf pino dotenv execa

# Dev dependencies
npm install -D typescript tsx tsup vitest @types/node @typescript-eslint/eslint-plugin @typescript-eslint/parser eslint
```

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| Commander.js | oclif | Use oclif if the plugin marketplace is the primary feature (oclif has a superior plugin ecosystem), or if you need built-in auto-update. Commander's 25ms startup matters here — `codegraph impact` is called from shell scripts and git hooks. |
| Commander.js | yargs | Yargs is reasonable for declarative config-heavy CLIs. Commander is simpler for the command hierarchy CodeGraph needs: `init`, `sync`, `impact`, `query`. |
| tsup | tsc | Use raw `tsc` only for library-only packages. tsup handles dual CJS/ESM output, bin executable shebang injection, and declaration maps automatically. |
| tsup | esbuild (direct) | esbuild is what tsup uses internally. Only reach for esbuild directly if tsup's abstractions become limiting — unlikely here. |
| neo4j-driver | neo4j-driver-bolt-connection | neo4j-driver-bolt-connection is a lower-level internal package. Never use directly — neo4j-driver is the stable public API. |
| @anthropic-ai/sdk | Fetch API (raw) | Raw fetch is viable but you lose retry logic, streaming helpers, and typed responses. Use the SDK. |
| Zod v4 | Zod v3 | Zod v3 if you have third-party libraries that haven't migrated yet. The MCP SDK requires Zod 3.25+. Zod v4 is backwards compatible for most usages — prefer v4. |
| dockerode | child_process (docker CLI) | Use child_process/execa as a last resort. dockerode speaks the Docker Remote API directly, avoiding PATH dependency on docker binary. |
| pino | winston | Winston if you need multiple simultaneous logging transports (file + HTTP + console). For a CLI/MCP Server, pino's single fast JSON stream is sufficient. |
| vitest | Jest | Jest if you have an existing Jest config to reuse. For greenfield TypeScript, vitest is strictly better: native TS, no @types/jest, faster. |

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| console.log in MCP Server | stdio is reserved for JSON-RPC. Any console output corrupts the MCP protocol stream and crashes Claude Code integration. This is silent and hard to debug. | pino routing to stderr, or a file transport. In MCP Server context: `pino({ transport: { target: 'pino/file', options: { destination: './codegraph.log' } } })` |
| ts-node | Deprecated in favor of tsx. tsx is 3-5x faster, handles ESM correctly, requires no tsconfig.json fiddling for `module: commonjs`. | tsx |
| @types/neo4j (unofficial) | neo4j-driver ships its own TypeScript types. The unofficial @types/neo4j package is outdated and conflicts. | neo4j-driver (built-in types) |
| Framework-specific AST parsers (ts-morph, babel-parser) | CodeGraph's differentiator is AI-powered language-agnostic parsing. Adding AST parsers reintroduces per-language maintenance burden that AI eliminates. ts-morph is fine as a *fallback* for TypeScript-only resolution hints, but must not be the primary parsing strategy. | @anthropic-ai/sdk with structured outputs |
| SSE transport for MCP | SSE transport is being deprecated in MCP spec. HTTP Streamable is the replacement for remote servers. For Claude Code (local), stdio is always correct. | StdioServerTransport from @modelcontextprotocol/sdk |
| Neo4j OGM / neo4j-ogm | Java-ecosystem OGM ported to JS; adds abstraction that conflicts with direct Cypher control needed for dynamic graph queries. Cypher is AI-readable and the right level of abstraction for CodeGraph. | neo4j-driver with raw Cypher strings |
| chalk@5 with CJS output | chalk@5 is pure ESM. If tsup emits CJS for the CLI bin, chalk@5 will throw ERR_REQUIRE_ESM. Either pin chalk@4 (CJS-compatible) or ensure the bin entrypoint is ESM (.mjs). | chalk@4 for CJS output, or configure tsup format to esm only |

## Stack Patterns by Variant

**CLI entrypoint (src/cli.ts):**
- Use Commander.js subcommands: `program.command('init')`, `program.command('sync')`, `program.command('impact <target>')`
- Load dotenv at startup: `import 'dotenv/config'`
- Use ora for spinners during sync and impact traversal
- Exit with `process.exit(1)` on errors — Commander expects this for shell script composability

**MCP Server entrypoint (src/mcp.ts):**
- Use `StdioServerTransport` only (not HTTP) — Claude Code spawns the server as a child process
- NEVER write to stdout — all pino logs must go to stderr or file
- Register tools: `graph_query`, `impact_analysis`, `sync_codebase`
- Use `zod` schemas for all tool input definitions (MCP SDK validates against them)
- Keep the MCP server process lightweight — no dotenv loading, no spinner output

**Neo4j connection (src/graph/client.ts):**
- Use `neo4j.driver(uri, neo4j.auth.basic(user, pass))` from neo4j-driver
- Always call `driver.verifyConnectivity()` before first use — surface "Neo4j not running" errors early
- Use sessions with `session.run(cypher, params)` — never string-interpolate user input into Cypher (injection risk)
- Close sessions in `finally` blocks — unmatched sessions leak Bolt connections

**AI parsing (src/parser/ai-parser.ts):**
- Use `@anthropic-ai/sdk` with `tool_use` or structured outputs (`anthropic-beta: structured-outputs-2025-11-13`)
- Define graph extraction schema with Zod, convert to JSON Schema for the API call
- Chunk large files — Claude's context window handles most files but >500 LOC files should be split by function boundaries
- Cache AI extraction results by file hash — re-running sync on unchanged files wastes API calls

**Docker lifecycle (src/docker/neo4j.ts):**
- Use dockerode to check if Neo4j container exists before `codegraph init`
- Mount a volume to a `.codegraph/data` directory in the project root for persistence
- Set `NEO4J_AUTH=neo4j/codegraph` as default, exposed via `conf` config override
- Use `neo4j:5.26-community` image (latest stable community; avoid `latest` tag in Docker for reproducibility)

## Version Compatibility

| Package A | Compatible With | Notes |
|-----------|-----------------|-------|
| @modelcontextprotocol/sdk@1.27.1 | zod@3.25+ or zod@4.x | MCP SDK peer dep is Zod 3.25+; Zod v4 is backwards compatible. Use Zod v4. |
| chalk@5.x | Node 20 ESM | chalk@5 is pure ESM. If CLI bin is CJS (common with tsup default), use chalk@4 or set `format: ['esm']` in tsup config. |
| neo4j-driver@6.0.1 | Node 18+ | Driver docs state Node 18 minimum. Node 20 LTS is confirmed compatible. |
| @anthropic-ai/sdk@0.78.0 | TypeScript 4.9+ | SDK supports TS 4.9+; recommend TS 5.x for stricter inference. |
| tsup@8.5.1 | TypeScript 5.x | tsup 8.x requires Node 18+ and works with TypeScript 5.x. Older tsup versions had ESM declaration emit bugs. |
| vitest@4.0.18 | TypeScript 5.x | vitest 4.x supports TypeScript 5.5+ officially. Works with Node 18+. |

## Sources

- npm registry (verified 2026-03-09): neo4j-driver@6.0.1, @modelcontextprotocol/sdk@1.27.1, @anthropic-ai/sdk@0.78.0, zod@4.3.6, commander@14.0.3, tsup@8.5.1, tsx@4.21.0, vitest@4.0.18, dockerode@4.0.9, chalk@5.6.2, ora@9.3.0, pino@10.3.1, conf@15.1.0, typescript@5.9.3
- [Neo4j JavaScript Driver Manual](https://neo4j.com/docs/javascript-manual/current/) — v6.x compatibility, Node 18+ requirement — HIGH confidence
- [MCP TypeScript SDK GitHub](https://github.com/modelcontextprotocol/typescript-sdk) — transport types, v2 pre-alpha status, stdio best practices — HIGH confidence
- [MCP Official Docs](https://modelcontextprotocol.io/docs/develop/build-server) — server/tool/resource registration patterns — HIGH confidence
- [Claude Structured Outputs Docs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) — structured-outputs-2025-11-13 beta, tool_use patterns — HIGH confidence
- [Neo4j Docker Hub](https://hub.docker.com/_/neo4j) — image tags, NEO4J_AUTH env var, volume mount patterns — HIGH confidence
- [Zod v4 InfoQ announcement](https://www.infoq.com/news/2025/08/zod-v4-available/) — v4 stable, performance benchmarks — MEDIUM confidence
- [MCP stdio transport best practices](https://dev.to/zrcic/understanding-mcp-server-transports-stdio-sse-and-http-streamable-5b1p) — stdout corruption warning, stderr routing — MEDIUM confidence
- [tsup guide](https://generalistprogrammer.com/tutorials/tsup-npm-package-guide) — dual CJS/ESM output, bin entrypoint — MEDIUM confidence
- [TypeScript ESM/CJS publishing state 2025](https://lirantal.com/blog/typescript-in-2025-with-esm-and-cjs-npm-publishing) — chalk@5 ESM-only caveat — MEDIUM confidence

---
*Stack research for: CodeGraph — AI-native code analysis graph framework*
*Researched: 2026-03-09*
