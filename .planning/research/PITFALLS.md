# Pitfalls Research

**Domain:** AI-native code analysis graph framework (CodeGraph)
**Researched:** 2026-03-09
**Confidence:** MEDIUM — core pitfalls verified via multiple sources; AI-parser-specific pitfalls extrapolated from LLM reliability literature (no direct precedent for this exact architecture)

---

## Critical Pitfalls

### Pitfall 1: AI Parser Output Non-Determinism Breaks Graph Consistency

**What goes wrong:**
The AI parser runs on the same file twice and produces different node names, different edge types, or misses relationships entirely. Over time, the graph accumulates duplicate nodes (`UserService` vs `user_service` vs `UserServiceClass`) and phantom edges. Impact queries return different results depending on when `sync` was last run. Trust in the tool collapses.

**Why it happens:**
LLMs are fundamentally probabilistic systems. The same prompt on the same code produces different tokenization paths and different outputs. Temperature > 0 compounds this. Without schema enforcement on the output, the parser can return valid-looking JSON that is semantically inconsistent with previous parses of the same file. This is documented behavior — "even when you ground LLMs, 1 out of every 20 tokens coming out might be completely wrong" (Vectara research).

**How to avoid:**
- Use `temperature: 0` for all AI parsing calls — eliminates stochastic variance
- Enforce a strict JSON Schema for all parser output with required fields, allowed node types as an enum, and allowed edge types as an enum — reject non-conforming output and retry with an explicit correction prompt
- After each parse, run a determinism check: re-parse one randomly selected file from the batch and compare output using structural equality (not string equality)
- Use canonical naming rules in the prompt: "always use the exact identifier as it appears in the source code, never rename or normalize"
- Implement node deduplication logic in the Neo4j write layer using `MERGE` not `CREATE` with a stable unique key (file path + identifier name + node type)

**Warning signs:**
- Neo4j node count grows on every `sync` without corresponding new files
- `codegraph impact` returns different results on consecutive runs against the same uncommitted code
- Duplicate node labels appearing in Neo4j Browser (e.g., two `Endpoint` nodes with the same path)
- Test suite starts flaking without code changes

**Phase to address:** Phase 1 (AI Parser foundation) — schema enforcement and `temperature: 0` must be locked in from the first working parser. Retrofitting determinism after the graph is populated requires a full wipe and re-index.

---

### Pitfall 2: Graph Schema Is Too Granular — Queries Become Impractical

**What goes wrong:**
The initial schema models everything at maximum fidelity: every local variable, every loop, every expression. The graph has 500k nodes for a medium-sized codebase. Simple impact queries traverse millions of edges and timeout. The schema becomes impossible to reason about, and useful Cypher queries become expert-only. The tool is technically impressive but practically unusable.

**Why it happens:**
The temptation when building a code knowledge graph is to capture everything — "more data = more intelligence." This is wrong for impact analysis use cases. Neo4j research confirms: "overusing relationships leads to complex and hard-to-maintain graph models." CodeXGraph and similar academic projects make this exact mistake and then require bespoke query optimization for every new use case. The project's stated node types (Service, Module, Endpoint, Function, JSONSchema, JSONField, DBTable, DBColumn, File, Test) are at the right level — but implementation pressure will push toward adding more granular types.

**How to avoid:**
- Freeze the node taxonomy at the types defined in PROJECT.md — do not add new node types without a measurable use case that existing types cannot serve
- Design the schema top-down from the queries you need to run, not bottom-up from what code contains
- Set a hard limit: impact analysis must complete in under 2 seconds on a 100k LOC codebase — if it doesn't, the schema is too granular
- Use `CALLS` and `IMPORTS` relationships only for direct (not transitive) dependencies — let Cypher variable-length traversal handle transitivity at query time with depth bounds
- Write the three most important Cypher queries before finalizing the schema; if they require more than 3 hops to express, the schema is wrong

**Warning signs:**
- `codegraph sync` on a small codebase (~10k LOC) produces > 10,000 nodes
- Impact queries regularly exceed 500ms
- Adding a new framework requires inventing more than 2 new node types
- Developers look at the Neo4j Browser visualization and say "I can't read this"

**Phase to address:** Phase 1 (schema design) — the schema must be prototyped and validated against real query patterns before any parsing infrastructure is built. A schema pivot after Phase 2 requires rebuilding all parsers and all stored data.

---

### Pitfall 3: Neo4j Docker Volume Not Configured — Data Lost on Container Restart

**What goes wrong:**
User runs `codegraph init`, syncs their codebase (10 minutes of AI parsing), restarts their computer or Docker, and all graph data is gone. `codegraph sync` must re-run from scratch. The tool is perceived as unreliable and broken on first serious use.

**Why it happens:**
Neo4j in Docker stores data in `/data` inside the container. Without a volume mount, all data is ephemeral — container stop destroys it. Neo4j's own documentation states: "The default configuration provided by the Neo4j image is intended for learning about Neo4j but must be modified to make it suitable for production use." The default memory limits (512M pagecache, 512M heap) will also cause OOM failures on larger codebases before the data-loss problem even surfaces.

**How to avoid:**
- `codegraph init` must generate a `docker-compose.yml` with volume mounts to `~/.codegraph/neo4j/data` and `~/.codegraph/neo4j/logs` — never rely on ad-hoc `docker run` commands in user documentation
- Set sane production memory defaults in the generated compose file: at minimum `NEO4J_dbms_memory_pagecache_size=1G` and `NEO4J_server_memory_heap_max__size=1G`
- Include health checks in the compose definition so `codegraph sync` waits for Neo4j to be truly ready before writing
- On first `codegraph sync`, detect if the graph is empty despite a previous sync having run, and warn the user that data was lost (check for a sentinel node created at init time)

**Warning signs:**
- Users report "starting fresh" every time they restart
- `codegraph sync` always shows 100% new nodes even on unchanged codebases
- Support issues mention "graph empty after reboot"

**Phase to address:** Phase 1 (infrastructure setup) — `codegraph init` is the first user-facing command; a broken init experience kills adoption before the tool's value is ever demonstrated.

---

### Pitfall 4: Unbounded Cypher Traversals Cause OOM on Medium Codebases

**What goes wrong:**
A query like `MATCH (n)-[*]->(m) WHERE n.name = 'users.email' RETURN m` with no depth bound traverses the entire graph. On codebases with circular or transitive dependencies (which are normal), the query never terminates or exhausts heap memory. The Neo4j process crashes, taking the Docker container down. User data is not lost (volumes are mounted) but the experience is catastrophic.

**Why it happens:**
Unbounded `[*]` traversal in Cypher explores every reachable path. In real codebases, import graphs have cycles (A imports B imports C imports A via re-exports). Without depth bounds, traversal becomes infinite or exponential. This is a known Neo4j performance pitfall: "queries doing unbounded traversals across all relationship types cause significant performance problems" and "memory issues occur when long-running queries retain large result sets in heap."

**How to avoid:**
- Never emit a Cypher query with `[*]` — always use `[*1..N]` with an explicit max depth, default N=5 for impact analysis
- Set a query timeout at the driver level: `session({ defaultAccessMode: READ, maxTransactionRetryTime: 10000 })`
- Detect and surface circular dependencies as a warning during `sync`: `MATCH (a)-[*1..10]->(a) RETURN a LIMIT 1` — if any cycle exists, log it
- For impact analysis, prefer APOC `apoc.path.subgraphNodes` with relationship filter and max depth over raw variable-length patterns
- Add query execution time logging from day one — if any query exceeds 1 second in tests, treat it as a bug

**Warning signs:**
- `codegraph impact` hangs on certain nodes
- Docker container CPU usage hits 100% during impact queries
- Users report Neo4j container OOM-killed after running impact analysis
- Queries behave differently on codebases with circular imports

**Phase to address:** Phase 2 (impact analysis implementation) — all Cypher queries must be written with explicit depth bounds and tested against synthetic codebases that include cycles before any user-facing release.

---

### Pitfall 5: Incremental Sync Misses Deletions — Ghost Nodes Accumulate

**What goes wrong:**
Developer deletes a file or renames a function. `codegraph sync` runs, parses the changed files, and adds new nodes for the new state — but never removes the old nodes. The graph fills with ghost nodes representing deleted code. Impact analysis for the deleted endpoint still returns results. After 3 months, 30% of graph nodes represent code that no longer exists.

**Why it happens:**
Incremental sync strategies naturally focus on additions (new/changed files produce new nodes). Deletion handling requires knowing what was there before and comparing against what is there now. This is a non-trivial diffing problem, and most implementations skip it to ship faster. File-based sync that uses mtime checking will miss renames (old path deleted, new path added) and will not detect when a function is removed from a file that otherwise changed for other reasons.

**How to avoid:**
- Implement a "mark and sweep" strategy in sync: before parsing, mark all existing nodes for a file as `pending_delete`. After parsing completes successfully, remove all nodes still marked `pending_delete`. This handles both deletions and intra-file removals
- Tie every node to its source file via a `FILE_CONTAINS` edge — this makes the sweep query straightforward: `MATCH (f:File {path: $path})-[:FILE_CONTAINS]->(n) WHERE n.sync_id <> $current_sync_id DELETE n`
- Track a `sync_id` (timestamp or monotonic counter) on all nodes — nodes not updated in the current sync are stale
- Test deletion handling explicitly in the test suite: sync a codebase, delete a function, sync again, assert the function node is gone

**Warning signs:**
- Node count grows monotonically even when codebase size is stable
- Deleted endpoints still appear in `codegraph impact` output
- Running `codegraph sync --full` shows dramatically different node counts than incremental sync

**Phase to address:** Phase 2 (sync implementation) — incremental sync architecture must be designed with deletion handling from the start. Adding it later requires a schema change (adding `sync_id` to all nodes) and a full re-index.

---

### Pitfall 6: MCP Server Tool Design Mismatch — Claude Ignores or Misuses Tools

**What goes wrong:**
The MCP server exposes tools that Claude Code doesn't invoke correctly — either Claude chooses not to use them (preferring direct file reads), uses them at the wrong time, or passes arguments in unexpected formats. The MCP integration "works" technically but doesn't change how Claude Code actually assists developers in practice. The core differentiator of the tool is invisible.

**Why it happens:**
MCP tool design for LLM agents is fundamentally different from API design for human developers. The tool name and description are the primary discovery mechanism — LLMs read descriptions to decide when to call a tool. Tools with generic names (`query_graph`) or overly technical descriptions ("execute Cypher query against Neo4j") are skipped in favor of simpler approaches. Claude Code also has a tool-call budget and will not make speculative calls with unclear return values.

**How to avoid:**
- Name tools from a developer's intent perspective: `get_impact_of_change` not `query_graph`; `list_callers_of_function` not `get_relationships`
- Tool descriptions must answer: "when should Claude use this?" — include the trigger condition: "Use this tool before modifying any database column, endpoint, or schema to understand what will break"
- Return human-readable structured output (markdown-formatted list of affected components), not raw Cypher result sets
- Limit the number of exposed MCP tools to 5-7 maximum — more than 10 tools causes LLM decision paralysis
- Test MCP integration empirically: write a prompt that asks Claude Code to assess the impact of a specific change, and verify it actually calls the MCP tool in that scenario

**Warning signs:**
- Claude Code responds to "what will break if I change X" by reading files directly instead of calling `codegraph` MCP tools
- MCP tools are called with incorrect argument formats
- Tool call rate in Claude Code sessions is near zero
- Users report "it doesn't seem to use the graph"

**Phase to address:** Phase 3 (MCP Server) — tool design must be user-tested against real Claude Code sessions before shipping. A technically correct MCP server that Claude doesn't use in practice is a complete failure of the feature.

---

### Pitfall 7: OSS Adoption Killed by Setup Friction

**What goes wrong:**
The tool requires Docker installation, Neo4j container startup, npm global install, and then a multi-minute initial sync before showing any value. Developers abandon during setup. GitHub stars accumulate but active users don't. The project stagnates because feedback from real users never comes.

**Why it happens:**
Research shows 40.6% of developers abandon a tool if setup is painful, and 49.3% go straight to the quickstart rather than reading documentation. CodeGraph has inherent complexity (Docker + Neo4j + npm + AI parsing) that most OSS tools don't. Each layer of setup is a dropout point. Docker-required tools face additional resistance from developers on restricted machines or those who simply don't have it installed.

**How to avoid:**
- The `codegraph init` command must do everything in one shot: detect Docker, pull the Neo4j image, start the container, verify connectivity, and print "Ready. Run `codegraph sync` to index your project." — no manual Docker commands in the README
- `codegraph init` must complete in under 2 minutes including image pull (use Neo4j community image, not enterprise)
- Add a progress bar and real-time status output to `sync` — silent tools feel broken even when working
- Provide a "quick demo" mode: `codegraph demo` that syncs a bundled sample project (not the user's code) and runs a sample impact query, showing value before the user indexes anything
- README must lead with the value demonstration ("What will break if I change `users.email`?"), not installation instructions
- Target "under 5 minutes from `npm install -g codegraph` to seeing a real impact result" as a hard product constraint

**Warning signs:**
- README has more than 5 steps before the first working command
- GitHub issues are primarily "Docker not found" or "Neo4j failed to start"
- Analytics show high install counts but low `sync` completion rates
- Time-to-first-value exceeds 5 minutes in user testing

**Phase to address:** Phase 1 (CLI foundation) — the `init` command experience sets the adoption trajectory. A painful init cannot be patched after users have already churned.

---

## Technical Debt Patterns

Shortcuts that seem reasonable but create long-term problems.

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Use `CREATE` instead of `MERGE` in Neo4j writes | Simpler code, slightly faster writes | Duplicate nodes on every sync run, corrupted graph state | Never — MERGE from day one |
| Skip `sync_id` tracking on nodes | Faster to build | Cannot detect deletions; ghost nodes accumulate forever | Never |
| Use temperature > 0 in AI parser | More "creative" extraction (no benefit) | Non-deterministic output breaks graph consistency | Never |
| Hardcode Cypher query depth as unbounded `[*]` | Simpler queries | OOM crashes on any codebase with cycles | Never |
| Expose raw Cypher results from MCP tools | No result formatting needed | Claude cannot interpret raw Neo4j result sets usefully | Never |
| Skip Docker health checks in compose file | Simpler compose config | `codegraph sync` fails intermittently as it races Neo4j startup | Only in local dev, never in shipped config |
| Parse entire codebase on every sync | No deletion/diffing logic needed | Minutes of AI API calls on every code change | Only in v0.1 prototype |

---

## Integration Gotchas

Common mistakes when connecting to external services.

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| Neo4j Docker | Starting Neo4j and immediately writing — Neo4j needs 5-15 seconds to be ready | Use health check: poll `bolt://localhost:7687` until connection succeeds before writing |
| Neo4j Docker | Using default port 7687 without checking if another Neo4j instance is running | `codegraph init` must check for port conflicts and fail with a clear message |
| Neo4j Docker | Default memory too low for medium codebases | Generate compose file with `NEO4J_server_memory_heap_max__size=2G` |
| Claude Code MCP | Registering MCP server in global config only | Support both global and project-scoped `.claude/mcp.json` — project scope is safer for OSS tool |
| Claude Code MCP | JSON config with trailing commas — silent failure | Validate generated MCP config JSON before writing |
| Claude Code MCP | Assuming tool will be invoked automatically | Tools are only used when Claude explicitly decides to; test empirically |
| AI Parser (Claude) | Sending entire large files in one prompt | Files > 500 LOC should be chunked with context overlap at natural boundaries (class/function level) |

---

## Performance Traps

Patterns that work at small scale but fail as usage grows.

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Full codebase re-parse on every sync | Sync takes 30+ seconds on first run, acceptable. Takes 30 seconds on every `git save`. | Implement file mtime or content hash-based change detection from Phase 2 | At ~500 files, becomes unusable for frequent syncing |
| Unbounded Cypher traversal for impact analysis | Fast on small codebases, OOM on real ones | `[*1..5]` depth limit on all variable-length patterns | At ~5k nodes with transitive dependencies |
| Loading entire graph into memory for analysis | Fast for 1k nodes, 10+ second load for 100k nodes | Use Cypher streaming queries, never `RETURN *` | At ~50k nodes |
| No indexes on frequently-queried properties | Queries fast on dev machine (~1k nodes), slow in production | Create indexes on `File.path`, `Endpoint.path`, `DBColumn.name`, `Function.name` at init time | At ~10k nodes |
| Storing full file contents as node properties | Convenient for context retrieval | File content belongs in the filesystem, not the graph — store only path references | At ~1k files, Neo4j heap pressure becomes severe |

---

## Security Mistakes

Domain-specific security issues beyond general web security.

| Mistake | Risk | Prevention |
|---------|------|------------|
| MCP server has no input validation on Cypher generation | If the tool accepts arbitrary user input and interpolates it into Cypher, prompt injection can extract the entire graph | Always use parameterized Cypher queries — never string-interpolate user input into query text |
| Storing Neo4j credentials in plaintext in project directory | Credentials committed to git, exposed in repos | Store credentials in `~/.codegraph/config` (user home, outside project root), never in `.codegraph/` inside the project |
| AI parser receives full file contents including secrets | .env files, private keys, API tokens sent to AI API | Default ignore list must include `.env`, `*.pem`, `*.key`, `*.secret`, `*credentials*` — match `.gitignore` patterns |
| Docker container runs Neo4j with default credentials | `neo4j/neo4j` is publicly known; if port 7687 is exposed | Generate random password at `codegraph init`, store in `~/.codegraph/config`, pass via environment variable |

---

## UX Pitfalls

Common user experience mistakes for CLI tools in this domain.

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Silent sync with no progress output | Users think the tool crashed during the 2-5 minute AI parsing phase | Stream progress: "Parsing file 23/156: src/api/users.ts" |
| Impact results are raw node IDs | Users cannot act on "Node 4a2c → Node 8f91" | Return human-readable output: "POST /users (src/api/users.ts:45) depends on users.email" |
| Error messages reference internal Neo4j errors | "ServiceUnavailable: Connection was closed" is meaningless | Catch driver errors and translate: "Neo4j is not running. Start it with: docker compose -f ~/.codegraph/docker-compose.yml up -d" |
| No way to verify the graph is current | User doesn't know if last sync captured their latest changes | Add `codegraph status` that shows: last sync time, files changed since sync, and sync freshness rating |
| `codegraph sync` requires running from project root | Users run it from subdirectories; tool silently indexes wrong codebase | Detect project root by walking up to find `package.json`/`pyproject.toml`/`.git` |

---

## "Looks Done But Isn't" Checklist

Things that appear complete but are missing critical pieces.

- [ ] **AI Parser:** Produces valid JSON — verify it also produces *consistent* JSON (same file parsed twice yields identical output via determinism test)
- [ ] **Neo4j sync:** Adds nodes correctly — verify it also *removes* deleted nodes (deletion test: sync, delete file, sync again, check node is gone)
- [ ] **Impact analysis:** Returns results — verify results are *accurate* (cross-reference against manual code grep for 5 known dependencies)
- [ ] **Docker init:** Starts Neo4j container — verify it also persists data across container restart (stop container, start it, confirm graph is intact)
- [ ] **MCP Server:** Tools are registered and callable — verify Claude Code *actually uses them* in a real development session (empirical test, not unit test)
- [ ] **Incremental sync:** Faster than full sync — verify it correctly handles file renames (old path node gone, new path node present)
- [ ] **CLI install:** `npm install -g codegraph` works — verify it works on a clean machine with no prior CodeGraph setup (no implicit global dependencies)

---

## Recovery Strategies

When pitfalls occur despite prevention, how to recover.

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Graph inconsistency from non-deterministic parsing | HIGH | `codegraph sync --full --force-wipe` — wipe graph and re-index from scratch; unavoidable if duplicate nodes are widespread |
| Schema too granular after Phase 1 | HIGH | Schema migration requires new node type definitions, new parser prompts, full wipe and re-index; cost doubles after Phase 2 |
| Neo4j data loss (no volume mount) | MEDIUM | Data is unrecoverable; add volume mount, run full re-index; future loss prevented |
| Ghost node accumulation (no deletion logic) | MEDIUM | Write a one-time cleanup query to remove nodes whose source files no longer exist; then implement deletion properly |
| MCP tool design mismatch | LOW | Tool descriptions and names can be updated without schema changes; re-test empirically after each update |
| OSS adoption friction | MEDIUM | Cannot recapture churned users; improve init experience and re-launch; requires marketing effort |

---

## Pitfall-to-Phase Mapping

How roadmap phases should address these pitfalls.

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| AI parser non-determinism | Phase 1 (AI Parser) | Determinism test: parse same file twice, assert identical output |
| Schema too granular | Phase 1 (Schema Design) | Impact query performance test: < 2 seconds on 100k LOC codebase |
| Neo4j data loss (no volume) | Phase 1 (Infrastructure) | Container restart test: data survives `docker compose down && docker compose up` |
| Unbounded Cypher traversal OOM | Phase 2 (Impact Analysis) | Cycle test: run impact query on codebase with known circular imports |
| Incremental sync misses deletions | Phase 2 (Sync) | Deletion test: sync, delete function, sync again, assert node removed |
| MCP tool design mismatch | Phase 3 (MCP Server) | Empirical test: Claude Code uses tool in 5/5 test sessions without prompting |
| OSS setup friction | Phase 1 (CLI foundation) | Time-to-first-value test: < 5 minutes from `npm install -g` to impact result |

---

## Sources

- [Neo4j: Data Modeling Design Mistakes to Avoid in Graph Databases](https://neo4j.com/blog/graph-data-science/data-modeling-pitfalls/) — MEDIUM confidence (article structure confirmed, body not fully accessible)
- [Challenges with LLM Output Consistency](https://apxml.com/courses/prompt-engineering-llm-application-development/chapter-7-output-parsing-validation-reliability/challenges-llm-output-consistency) — MEDIUM confidence
- [Neo4j Docker Operations Manual — Persisting Data with Volumes](https://neo4j.com/docs/operations-manual/current/docker/mounting-volumes/) — HIGH confidence (official docs)
- [Neo4j Docker Operations Manual — Introduction](https://neo4j.com/docs/operations-manual/current/docker/introduction/) — HIGH confidence (official docs)
- [Claude Code MCP Integration Bug — Tools Not Exposed](https://github.com/anthropics/claude-code/issues/3426) — HIGH confidence (official GitHub issue)
- [Connect Claude Code to tools via MCP](https://code.claude.com/docs/en/mcp) — HIGH confidence (official docs)
- [Six Things Developer Tools Must Have to Earn Trust and Adoption — Evil Martians](https://evilmartians.com/chronicles/six-things-developer-tools-must-have-to-earn-trust-and-adoption) — MEDIUM confidence
- [What 202 Open Source Developers Taught Us About Tool Adoption](https://www.catchyagency.com/post/what-202-open-source-developers-taught-us-about-tool-adoption) — MEDIUM confidence
- [Neo4j Cypher Query Performance Pitfalls](https://thelinuxcode.com/neo4j-cypher-query-language-practical-patterns-pitfalls-and-performance/) — MEDIUM confidence
- [The Production-Ready Neo4j Guide: Performance Tuning and Best Practices](https://medium.com/@satanialish/the-production-ready-neo4j-guide-performance-tuning-and-best-practices-15b78a5fe229) — MEDIUM confidence
- [RepoGraph: Enhancing AI Software Engineering with Repository-level Code Graph](https://arxiv.org/html/2410.14684v1) — MEDIUM confidence
- [MCP Server Naming Conventions](https://zazencodes.com/blog/mcp-server-naming-conventions) — MEDIUM confidence
- [Reliable Structured Output from Local LLMs: JSON Extraction Without Hallucination](https://markaicode.com/ollama-structured-output-pipeline/) — MEDIUM confidence
- [Neo4j Severe Performance Regression Issue #13585](https://github.com/neo4j/neo4j/issues/13585) — HIGH confidence (official GitHub issue)

---
*Pitfalls research for: AI-native code analysis graph framework (CodeGraph)*
*Researched: 2026-03-09*
