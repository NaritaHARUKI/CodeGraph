# CodeGraph

## What This Is

CodeGraph is an AI-native graph-driven development framework that converts codebases into a dependency graph stored in Neo4j. It enables developers and AI agents to understand the full chain of dependencies — from endpoints to JSON schemas to DB tables to columns — and perform change impact analysis to prevent regressions before they happen.

## Core Value

When you change anything in the codebase, you can instantly see everything that's affected — endpoints, schemas, tables, tests — before breakage occurs.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] CLI (`codegraph init/sync/impact`) that works end-to-end
- [ ] AI-powered code parsing (language/framework agnostic)
- [ ] Neo4j graph storage via Docker
- [ ] Change impact analysis with full dependency chain
- [ ] MCP Server for Claude Code / AI agent integration
- [ ] Plugin architecture for extensibility

### Out of Scope

- Framework-specific AST parsers — AI parser handles all languages
- Mobile/desktop GUI — CLI and MCP Server are the interfaces
- Self-hosted Neo4j management — Docker handles lifecycle
- Paid/SaaS features — OSS-first approach

## Context

### Problem

Typical development flow when a DB column changes:

```
DB change → API breaks → Frontend breaks → Tests fail
```

Root cause: dependencies are invisible. Developers don't see the chain until something breaks.

### Solution

Graph-connect everything:

```
DBColumn(users.email)
    ↕
JSONSchema(UserResponse)
    ↕
Endpoint(POST /login)
    ↕
Endpoint(POST /signup)
```

Run `codegraph impact users.email` → see all affected components instantly.

### Architecture

```
┌──────────────────┐
│  Claude Code     │ ← MCP Server
│  AI Agents       │
└────────┬─────────┘
         │ query / sync
         ▼
┌──────────────────┐
│  CodeGraph CLI   │
│  init / sync     │
│  impact / query  │
└────────┬─────────┘
         │
         ▼
┌──────────────────┐
│  Graph Engine    │
│  AI Parser       │ ← Claude Code reads code, extracts graph
│  Neo4j Client    │
└────────┬─────────┘
         │
         ▼
┌──────────────────┐
│  Neo4j (Docker)  │
└──────────────────┘
```

### Graph Data Model

**Nodes:** Service, Module, Endpoint, Function, JSONSchema, JSONField, DBTable, DBColumn, File, Test

**Edges:** CALLS, RETURNS, READS, WRITES, USES_SCHEMA, USES_TABLE, USES_COLUMN, IMPORTS, TESTS, HAS_FIELD, MAPS_TO

### AI Parser Approach

Instead of writing framework-specific AST parsers, CodeGraph uses AI (Claude Code) to read and understand code in any language/framework. The AI extracts structured graph data (nodes and edges) which is stored in Neo4j. This is the key differentiator — language/framework agnostic from day one.

### Integration Model

CodeGraph integrates into development workflows like GSD — as a development philosophy embedded in Claude Code. The MCP Server allows Claude Code to query the graph during development, understanding full dependency chains before making changes.

### Prior Art

Google, Microsoft, and Meta have internal code knowledge graphs, but no OSS equivalent exists. CodeGraph fills this gap.

## Constraints

- **Runtime**: TypeScript / Node.js — ecosystem alignment with npm distribution
- **GraphDB**: Neo4j via Docker — Cypher query language, OSS, AI-friendly
- **Distribution**: npm package (`codegraph`) — `npm install -g codegraph`
- **AI Dependency**: Claude Code as the AI parser — no external API keys required for parsing when used within Claude Code
- **Container**: Docker required for Neo4j — users must have Docker installed

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| AI Parser over AST | Language agnostic from day one, no per-framework maintenance | — Pending |
| Neo4j over alternatives | Cypher queries, OSS, native graph traversal, AI-friendly | — Pending |
| TypeScript implementation | npm ecosystem, ts-morph available if needed, same language as target users | — Pending |
| Docker for Neo4j | Consistent setup, `codegraph init` handles lifecycle | — Pending |
| MCP Server integration | Claude Code can query graph during development, like GSD integration | — Pending |
| Plugin architecture | OSS extensibility, community can add framework support | — Pending |

---
*Last updated: 2026-03-09 after initialization*
