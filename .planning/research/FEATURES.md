# Feature Research

**Domain:** AI-native code analysis graph framework (CLI + MCP Server)
**Researched:** 2026-03-09
**Confidence:** HIGH (multiple verified sources including direct competitor analysis)

---

## Feature Landscape

### Table Stakes (Users Expect These)

Features users assume exist. Missing these = product feels incomplete.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| `init` command | Every developer tool needs a zero-friction setup. "npm install -g codegraph && codegraph init" is the expectation. | LOW | Spin up Neo4j via Docker, write config file, done. |
| `sync` / index codebase | Core function — users can't do anything without the graph being populated. | HIGH | AI parser invocation per file is the bottleneck. Must be incremental after first run. |
| Incremental sync (changed files only) | Full re-parse on every sync is unusable for large codebases. Every comparable tool (Axon, CodeGraphContext, optave/codegraph) has this. | MEDIUM | File hash or git diff to detect changed files, re-parse only those. |
| `impact <symbol>` — blast radius | This is the stated core value. If it doesn't work reliably, the product has no reason to exist. | MEDIUM | Cypher traversal from a node outward via all edge types. |
| Natural language query (`query`) | MCP and AI-native tools set the expectation that you ask questions, not write query DSLs. | MEDIUM | Route through Claude Code with graph context; return structured results. |
| Human-readable CLI output | Developers scan output, not read walls of JSON. Every CLI tool must have decent text output with clear hierarchy. | LOW | Tree/table format for impact results; error messages that say what to do next. |
| Error messages that help | "Failed" with no context is a product-killer for OSS developer tools. | LOW | Tell user what command failed, why, and how to fix it. |
| Docker-managed Neo4j lifecycle | Users don't want to manually start/stop Neo4j. `codegraph init` starts it, `codegraph stop` stops it. | LOW | Wrap Docker commands; detect if container is running before operations. |
| Status / health check | Every graph tool needs a way to verify the system is working. | LOW | `codegraph status` — are nodes indexed? Is Neo4j up? Last sync time? |
| Configuration file | Reproducible setup across team members. Config should be committable (no secrets). | LOW | `.codegraph.json` or similar at project root. |

### Differentiators (Competitive Advantage)

Features that set the product apart. Not required, but valuable.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| AI parser (language/framework agnostic) | Every comparable tool uses tree-sitter or AST parsers, which require per-language/per-framework maintenance. CodeGraph's AI parser works on any language from day one. This is the core differentiator. | HIGH | Claude Code reads files, returns structured graph data. Quality depends on prompt engineering and model capability. |
| DB-column-to-endpoint dependency chain | The stated killer use case: `codegraph impact users.email` → all affected endpoints, schemas, tests. No existing OSS tool does cross-layer impact this way. | HIGH | Requires rich multi-layer graph model (DBColumn → JSONSchema → Endpoint → Test). |
| MCP Server for Claude Code | Makes CodeGraph a first-class citizen in AI-assisted development. AI agents query the graph during planning/coding rather than reading files blindly. Market is nascent (2024-2025), positioning early is high leverage. | MEDIUM | Expose graph query tools via MCP protocol. AI agents call `codegraph_impact`, `codegraph_query`, etc. |
| Plugin architecture for extensibility | OSS communities grow around extensibility. If framework-specific parsers (Rails, Django, NestJS) can be added as plugins, community drives growth. | HIGH | Plugin API must be stable before community builds on it. Define clear extension points. |
| `codegraph diff BASE..HEAD` (structural branch comparison) | Understand structural changes between branches at symbol level, not just line diff. Axon has this; it's valued in PR review workflows. | HIGH | Compare graph snapshots; surface new/removed/changed nodes and edges. |
| Change coupling analysis (git history) | Files that change together tend to break together. Axon uses 6-month git history to surface this. Valuable for refactoring risk assessment. | HIGH | Parse git log, compute co-change frequency, store as COUPLED_WITH edges. |
| Dead code detection | Every graph tool surfaces this as high-value. Nodes with zero incoming edges in the call graph are candidates for removal. | MEDIUM | Requires complete call graph; false positives for entry points (endpoints, event handlers). Need framework-aware filtering. |
| Semantic / natural language search | Ask "find all functions that write to the users table" rather than writing Cypher. AI translates intent to graph queries. | MEDIUM | Augments `query` command; depends on good graph model to return relevant results. |
| Raw Cypher access (`codegraph cypher`) | Power users want direct graph access. Axon has `axon cypher`. Enables custom analysis beyond what CLI commands provide. | LOW | Pass-through to Neo4j; read-only by default for safety. |

### Anti-Features (Commonly Requested, Often Problematic)

Features that seem good but create problems.

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| GUI / Web dashboard | Developers are used to visual graph explorers. Looks impressive in demos. | Mobile-desktop GUI is explicitly out of scope per PROJECT.md. Building a web UI is a full product track that would swamp v0.1. OSS tools that try to do everything rarely nail any one thing. | Add `--viz` flag later that outputs DOT/Mermaid format, consumable by existing tools. Consider a read-only Neo4j Bloom view as a zero-cost visual layer. |
| Real-time file watching (auto-sync) | Developers want the graph "always current" without running `codegraph sync`. | AI parsing is expensive (API cost + latency). A watch mode that calls Claude on every file save would burn tokens and slow the machine. Not viable for AI-based parsing unlike tree-sitter tools. | Explicit `codegraph sync` on demand. Optionally: `codegraph sync --watch` with debounce and cost warnings. |
| Framework-specific AST parsers | "Just add a TypeScript parser for better accuracy" | This is the exact maintenance trap the AI parser exists to avoid. Every language/framework needs its own parser, its own tests, its own updates when frameworks change. | Invest in improving AI parser prompt quality and structured output validation instead. |
| Multi-user / team sync | "Share the graph with the whole team" | Shared Neo4j with auth, data isolation, and sync conflict resolution is a product in itself (Sourcegraph, CodeScene). Outside OSS scope. | Each developer runs their own local instance. CI integration (read-only) is the team-shared artifact. |
| Security / vulnerability scanning | Code analysis tools often expand into security. "Just detect SQL injection while you're at it." | Security analysis requires different expertise, different graph properties (taint analysis, CFG), and different regulatory context. Scope creep that would distract from core value. | Stay focused on structural dependency analysis. Security tools (CodeQL, Semgrep) are the right tools for security. |
| SaaS / cloud version | "I don't want to run Docker" | Paid/SaaS features are explicitly out of scope. Creates licensing complexity, pricing pressure, and infrastructure burden that undermines OSS-first positioning. | Provide good Docker UX so local setup is frictionless. |
| IDE plugin (VS Code extension) | "I want impact in my editor" | Plugin development is a separate product track with its own release cycle, compatibility matrix, and support burden. Distraction from CLI/MCP core. | MCP Server already gives IDE integration via Claude Code. That's the plugin story. |

---

## Feature Dependencies

```
[Docker available]
    └──requires──> [Neo4j running]
                       └──requires──> [codegraph init]
                                          └──requires──> [codegraph sync]
                                                             └──requires──> [codegraph impact]
                                                             └──requires──> [codegraph query]

[Incremental sync]
    └──requires──> [File hash / git diff tracking]
    └──requires──> [First full sync completed]

[MCP Server]
    └──requires──> [Neo4j running with indexed data]
    └──requires──> [Graph query layer (Cypher)]
    └──enhances──> [codegraph impact] (AI agents call it programmatically)

[Plugin architecture]
    └──requires──> [Stable CLI and graph model] (plugins depend on stable APIs)
    └──enhances──> [AI parser] (plugins can provide pre-parse hints or post-parse validation)

[Dead code detection]
    └──requires──> [Complete call graph] (partial graph = false positives)
    └──requires──> [Framework-aware entry point list] (endpoints/handlers aren't "dead")

[Branch comparison / codegraph diff]
    └──requires──> [Graph snapshot capability] (need to compare two graph states)
    └──requires──> [Stable node identity] (nodes must be uniquely addressable across syncs)

[Change coupling analysis]
    └──requires──> [Git history access]
    └──enhances──> [codegraph impact] (adds risk scores to blast radius)

[Raw Cypher access]
    └──requires──> [Neo4j running]
    └──enhances──> [codegraph query] (power user escape hatch)
```

### Dependency Notes

- **`codegraph impact` requires `codegraph sync`:** Graph must be populated before any traversal.
- **MCP Server enhances `codegraph impact`:** When Claude Code uses MCP, it calls the same graph logic — the MCP layer is a protocol wrapper, not a separate implementation.
- **Plugin architecture requires stable graph model:** If node/edge types change between v0.1 and v0.2, plugins break. Stabilize the graph model before advertising plugin support.
- **Dead code detection conflicts with partial sync:** If only changed files are re-indexed, the call graph may be incomplete, causing false dead-code positives. Dead code detection needs a full, trusted index.
- **Branch comparison conflicts with in-place sync:** You need graph snapshots (not just current state) to compare branches. Adds storage complexity. Defer past v0.1.

---

## MVP Definition

### Launch With (v0.1)

Minimum viable product — what's needed to validate `codegraph impact` works end-to-end.

- [ ] `codegraph init` — Start Neo4j via Docker, write config, verify connectivity.
- [ ] `codegraph sync` — AI parser reads all files, extracts nodes/edges, writes to Neo4j. Full re-parse on first run.
- [ ] `codegraph impact <symbol>` — Traverse graph from named node, return all affected nodes grouped by depth/type. Human-readable output.
- [ ] `codegraph query <question>` — Natural language query routed through Claude Code with graph context.
- [ ] `codegraph status` — Verify Neo4j up, nodes indexed, last sync time.
- [ ] Incremental sync (changed files only) — `codegraph sync` after the first run should only re-parse changed files. Without this, sync on a real codebase is unusable.
- [ ] Human-readable impact output — Tree or table showing affected nodes by type (Endpoint, Schema, Test, etc.).
- [ ] Graph data model covering core node/edge types: Service, Module, Endpoint, Function, JSONSchema, JSONField, DBTable, DBColumn, File, Test with edges CALLS, RETURNS, READS, WRITES, USES_SCHEMA, USES_TABLE, USES_COLUMN, IMPORTS, TESTS, HAS_FIELD, MAPS_TO.

### Add After Validation (v0.1.x — v0.2)

Features to add once core `codegraph impact` is working and getting user feedback.

- [ ] MCP Server — Expose impact/query as MCP tools for Claude Code integration. High leverage for AI-native users, low marginal effort once graph layer is solid.
- [ ] Raw Cypher access (`codegraph cypher`) — Low complexity, high power-user value. Add quickly.
- [ ] Dead code detection (`codegraph dead-code`) — Valuable feature, requires complete graph. Add after graph model is stable.
- [ ] `--json` output flag — Machine-readable output for CI integration. Easy to add once human-readable output exists.
- [ ] Plugin architecture — Define extension points once the core API is stable. Community can contribute framework-specific parsers (post-parse enrichment, not pre-parse replacement).

### Future Consideration (v2+)

Features to defer until product-market fit is established.

- [ ] Branch comparison (`codegraph diff`) — Requires graph snapshot capability, stable node identity. High complexity, niche audience. Defer until core users request it.
- [ ] Change coupling analysis — Requires git history parsing and additional edge type. Valuable but non-trivial. Defer.
- [ ] Semantic / vector search — Add embedding layer for fuzzy "find code that does X" queries. High complexity; only valuable once graph is trusted and accurate.
- [ ] CI integration hooks — `codegraph impact --ci` that fails the build if impact > threshold. Needs stable API and proven accuracy first.
- [ ] Watch mode with debounce — `codegraph sync --watch` with cost warnings for AI parsing. Token cost makes this risky without guardrails.

---

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| `codegraph init` | HIGH | LOW | P1 |
| `codegraph sync` (full) | HIGH | HIGH | P1 |
| `codegraph impact` | HIGH | MEDIUM | P1 |
| Incremental sync | HIGH | MEDIUM | P1 |
| `codegraph status` | MEDIUM | LOW | P1 |
| Human-readable output | HIGH | LOW | P1 |
| `codegraph query` | HIGH | MEDIUM | P1 |
| MCP Server | HIGH | MEDIUM | P2 |
| `codegraph cypher` (raw) | MEDIUM | LOW | P2 |
| Dead code detection | MEDIUM | MEDIUM | P2 |
| `--json` output flag | MEDIUM | LOW | P2 |
| Plugin architecture | HIGH | HIGH | P2 |
| Branch comparison | MEDIUM | HIGH | P3 |
| Change coupling analysis | MEDIUM | HIGH | P3 |
| Semantic / vector search | MEDIUM | HIGH | P3 |
| CI integration hooks | MEDIUM | MEDIUM | P3 |
| Watch mode | LOW | MEDIUM | P3 |

**Priority key:**
- P1: Must have for v0.1 launch
- P2: Should have, add when possible (v0.1.x - v0.2)
- P3: Nice to have, future consideration (v2+)

---

## Competitor Feature Analysis

Tools analyzed: Axon, CodeGraphContext, dependency-cruiser, code-graph-rag, CodePathfinder.

| Feature | Axon | CodeGraphContext | dependency-cruiser | CodeGraph (our approach) |
|---------|------|-----------------|-------------------|--------------------------|
| Graph storage | FalkorDB (embedded) | KùzuDB / FalkorDB / Neo4j | None (in-memory, file output) | Neo4j (Docker) |
| Parser | tree-sitter | tree-sitter (14 langs) | Static import resolver | AI (Claude Code) — language agnostic |
| Languages supported | Python, JS, TS | 14 languages | JS, TS, CoffeeScript | Any (AI parser) |
| Impact analysis | YES — blast radius by depth with confidence scores | Partial (callers/callees) | YES — `--reach` flag | YES — core feature |
| MCP Server | YES | YES | NO | YES |
| CLI commands | 15+ | 6 | 2 | init/sync/impact/query |
| Dead code detection | YES | NO | YES (orphans) | Planned (v0.2) |
| Incremental sync | YES (~0.3s/file) | YES | YES | YES (required for v0.1) |
| Watch mode | YES | YES | NO | Anti-feature (AI cost) |
| Branch comparison | YES | NO | NO | Planned (v2+) |
| Web dashboard | YES (force-directed graph) | NO | NO (DOT output) | Anti-feature (out of scope) |
| Cross-layer impact (DB→API→Test) | NO (call graph only) | NO | NO | YES — core differentiator |
| Plugin architecture | NO | NO | NO | YES (planned) |
| OSS | YES | YES | YES | YES |
| Docker required | NO | NO | NO | YES (Neo4j) |

**Key gap CodeGraph fills:** Cross-layer dependency tracking (DB column → JSON schema → API endpoint → test). No existing OSS tool connects these layers. This is the unique value proposition that justifies the project.

**Key risk from competitors:** Axon and CodeGraphContext are directly competitive on AI-agent integration and MCP Server. CodeGraph's differentiation must be the cross-layer graph model and language-agnostic AI parser — not just "another code graph MCP server."

---

## Sources

- [CodeGraphContext GitHub](https://github.com/CodeGraphContext/CodeGraphContext) — direct feature comparison
- [Axon GitHub](https://github.com/harshkedia177/axon) — detailed feature list, CLI commands, MCP tools
- [dependency-cruiser GitHub](https://github.com/sverweij/dependency-cruiser) — OSS baseline capabilities
- [code-graph-rag GitHub](https://github.com/vitali87/code-graph-rag) — multi-language graph RAG features
- [CodePathfinder MCP](https://codepathfinder.dev/mcp) — MCP tool taxonomy for code analysis
- [FalkorDB Code Graph Analysis](https://www.falkordb.com/blog/code-graph-analysis-visualize-source-code/) — developer expectations research
- [Neo4j Codebase Knowledge Graph](https://neo4j.com/blog/developer/codebase-knowledge-graph/) — graph model patterns
- [Rustic AI CodePrism Architecture](https://rustic-ai.github.io/codeprism/blog/graph-based-code-analysis-engine/) — graph engine design patterns
- [Joern / Code Property Graph](https://docs.joern.io/code-property-graph/) — CPG standard for code graphs
- [Puppygraph Software Dependency Graphs](https://www.puppygraph.com/blog/software-dependency-graph) — dependency graph fundamentals

---

*Feature research for: AI-native code analysis graph framework (CodeGraph)*
*Researched: 2026-03-09*
