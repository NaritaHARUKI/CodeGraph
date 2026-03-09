# Phase 1: Foundation - Context

**Gathered:** 2026-03-09
**Status:** Ready for planning

<domain>
## Phase Boundary

Working Neo4j infrastructure, validated graph schema, and proven AI parser. Users can run `codegraph init` to start Neo4j via Docker, `codegraph status` to check health, and the AI parser correctly extracts a consistent graph from source code with Zod validation and determinism verification. Config is stored in committable `.codegraph.json`.

</domain>

<decisions>
## Implementation Decisions

### Parser invocation model
- Invoke Claude via Claude CLI (`claude`) subprocess — no Anthropic SDK, no API key required
- Claude CLI only — no fallback to SDK. Users must have Claude Code installed
- Use Haiku model for extraction (fast, cheap, sufficient with good prompting)
- On parse failure (invalid AI output): skip the file, log a warning, continue with remaining files
- No retry logic — skip and warn is sufficient for v1

### CLI output & experience
- `codegraph init`: step-by-step output with spinners and checkmarks for each stage (pulling image, starting container, verifying connection)
- `codegraph status`: formatted table/box display with sections for connection info, graph stats, and sync info
- Colors enabled by default with automatic TTY detection (disable in non-TTY environments like pipes and CI)
- CLI framework: Commander.js for argument parsing, subcommands, and help generation

### Docker/Neo4j setup flow
- If Docker is not installed or not running: fail immediately with clear error message and link to Docker install docs. No auto-start, no auto-install
- Neo4j Community Edition, latest stable tag (not pinned)
- Fixed defaults — container name: `codegraph-neo4j`, Bolt port: 7687, HTTP port: 7474. Not configurable in v1
- Data persistence via Docker named volume (not local directory)

### Graph schema boundaries
- Fixed set of 10 node types and 11 edge types as defined in PROJECT.md — no extensible/custom types
- Zod validation rejects any output that doesn't match the fixed schema (strict mode, no stripping)
- Node identity: qualified name format `filePath::symbolName` (human-readable, stable across re-parses)
- Minimal node metadata — only qualifiedName and type stored on nodes. No line numbers, file path, or language metadata in v1

### Claude's Discretion
- Spinner library choice (ora, nanospinner, etc.)
- Exact prompt engineering for AI parser extraction
- Docker container health check polling strategy
- `.codegraph.json` internal structure and defaults
- Error message wording and formatting
- Build tooling (tsup config, ESM/CJS strategy)

</decisions>

<specifics>
## Specific Ideas

No specific requirements — open to standard approaches

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- None — greenfield project, no existing code

### Established Patterns
- None — patterns will be established in this phase

### Integration Points
- npm package entry point (bin field in package.json)
- Docker daemon (socket/CLI for container management)
- Claude CLI (subprocess invocation for AI parsing)
- Neo4j Bolt protocol (driver connection for graph operations)

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 01-foundation*
*Context gathered: 2026-03-09*
