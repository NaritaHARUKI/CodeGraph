# CodeGraph

AI-native graph-driven development framework — codebase を Neo4j 依存グラフに変換し、変更の影響範囲を即座に把握する。

## Prerequisites

- Node.js ≥ 20
- Docker (Neo4j コンテナ用)
- [Claude CLI](https://docs.anthropic.com/en/docs/claude-cli) (AI パーサー・NL クエリ用)

## Getting Started

```bash
# インストール
npm install
npm run build

# Neo4j 起動 + スキーマ初期化
codegraph init
# → Docker で Neo4j コンテナを起動し、グラフスキーマを作成
# → .codegraph.json が生成される

# 接続確認
codegraph status

# コードベースをグラフに同期
codegraph sync
# → ソースファイルを Claude でパースし、Neo4j に書き込む
# → 2回目以降は変更ファイルのみ増分同期
```

## Usage

### 影響分析

```bash
# "email" を含むシンボルの変更影響を表示
codegraph impact email

# 出力例:
# Impact of: users.email::DBColumn
# ────────────────────────────────────────
# Endpoint (2)
#   ├── POST /api/users
#   └── PUT /api/users/:id
# Function (1)
#   └── validateEmail
# Total affected: 3
```

### 自然言語クエリ

```bash
# 自然言語でグラフを検索
codegraph query "users テーブルを使っているエンドポイントは？"

# → Claude が Cypher を生成 → Neo4j で実行 → 結果を表示
# ※ 書き込み系 Cypher (MERGE, DELETE 等) は自動でブロック
```

### 未使用コード検出

```bash
codegraph dead-code
# → どこからも参照されていないノードを一覧表示
# → エントリポイント (Endpoint, Service, Test, File) は除外
```

### 破壊的変更チェック (CI 向け)

```bash
# ベースラインを保存
codegraph check --save-baseline

# コード変更後にチェック
codegraph check
# → ノードやエッジの削除を検出 → 破壊的変更があれば exit 1
```

### JSON 出力 (CI パイプライン)

```bash
# 全コマンドで --json が使える
codegraph impact email --json
codegraph check --json
```

### MCP Server (Claude Code 連携)

プロジェクトルートに `.mcp.json` があるため、Claude Code が自動的に CodeGraph をツールとして認識する。

```bash
# 手動起動する場合
npm run mcp
```

Claude Code 内で使える 3 つのツール:

- **get_impact_of_change** — 「email カラム変えたら何が壊れる？」
- **query_codebase** — 「認証モジュールに依存してるテストは？」
- **sync_codebase** — 「コード変更したからグラフ更新して」

## Architecture

```
src/
├── cli/                        # CLI エントリポイント + 7 コマンド
│   ├── index.ts                # commander によるコマンド登録
│   └── commands/
│       ├── init.ts             # Docker + Neo4j セットアップ
│       ├── status.ts           # ヘルスチェック + ノード数
│       ├── sync.ts             # フル同期パイプライン
│       ├── impact.ts           # 影響分析ツリー表示
│       ├── query.ts            # 自然言語クエリ実行
│       ├── dead-code.ts        # 未使用コード検出
│       └── check.ts            # ベースラインdiff
│
├── core/                       # ビジネスロジック
│   ├── config.ts               # .codegraph.json の読み書き
│   ├── parser/
│   │   ├── schema.ts           # Zod グラフスキーマ (10 node labels + 11 edge types)
│   │   └── ai-parser.ts        # Claude CLI → JSON パース + バリデーション
│   ├── sync/
│   │   ├── pipeline.ts         # discover → hash → parse → write → sweep
│   │   ├── file-hash.ts        # SHA-256 ハッシュ
│   │   └── sweeper.ts          # mark-and-sweep 孤立ノード削除
│   ├── graph/
│   │   └── writer.ts           # MERGE ベースの冪等書き込み
│   ├── impact/
│   │   └── query.ts            # [*1..10] 可変長 Cypher トラバーサル
│   ├── query/
│   │   └── nl-query.ts         # Claude CLI → Cypher 生成 + ミューテーションガード
│   ├── check/
│   │   ├── snapshot.ts         # ベースラインスナップショット save/load
│   │   └── diff.ts             # 破壊的変更検出 (removed only)
│   └── dead-code/
│       └── query.ts            # 入次数ゼロのノード検出
│
├── neo4j/
│   ├── client.ts               # Neo4j ドライバ シングルトン
│   └── schema.ts               # 制約 + インデックス (10 labels × 2)
│
├── docker/
│   └── manager.ts              # コンテナライフサイクル管理
│
├── mcp/
│   └── server.ts               # MCP Server (3 tools + formatters)
│
└── types/
    ├── config.ts               # CodeGraphConfig
    └── graph.ts                # GraphData, GraphNode, GraphEdge
```

## CLI Commands

| コマンド | 用途 | 終了コード |
|---------|------|-----------|
| `codegraph init` | Docker + Neo4j + スキーマ + 設定ファイル作成 | 1 on error |
| `codegraph status` | 接続ヘルスチェック + ノード数 | 1 on disconnect |
| `codegraph sync` | フル同期パイプライン (増分対応) | 0 |
| `codegraph impact <symbol>` | 変更影響範囲のツリー表示 | 0 |
| `codegraph query <question>` | 自然言語 → Cypher → 結果 | 0 |
| `codegraph dead-code` | 未使用コード一覧 | 0 |
| `codegraph check [--save-baseline]` | 破壊的変更の検出 | 1 if breaking |

全コマンド `--json` フラグ対応 (CI 用)。

## MCP Server

Claude Code からツールとして利用可能。`.mcp.json` でプロジェクトスコープ登録済み。

| ツール名 | 内部呼び出し | 用途 |
|---------|------------|------|
| `get_impact_of_change` | `getImpact(symbol)` | シンボル変更の影響範囲 |
| `query_codebase` | `nlQuery(question)` | 自然言語でグラフ検索 |
| `sync_codebase` | `syncProject(config)` | グラフを最新コードに同期 |

StdioServerTransport (stdout = JSON-RPC)。`src/mcp/` 内に `console.log()` 禁止。

## Tests

16 テストファイル / 114 テスト / vitest

```
tests/
├── schema.test.ts              # スキーマバリデーション (10 labels, 11 edges, ID format)
├── ai-parser.test.ts           # Claude CLI モック, JSON パース, Zod バリデーション
├── config.test.ts              # 設定 read/write, デフォルト値
├── init.test.ts                # Docker チェック, コンテナライフサイクル
├── sync.test.ts                # フル/増分/混合同期, エラーハンドリング
├── sync-incremental.test.ts    # ハッシュマッチ, 変更検出, orphan sweep
├── impact.test.ts              # ノード探索, [*1..10] depth cap, CONTAINS マッチ
├── impact-display.test.ts      # chalk ツリー表示, ラベルグルーピング
├── writer.test.ts              # MERGE 冪等性, File ノード, syncRunId
├── query.test.ts               # プロンプト構築, ミューテーションガード, エラーパス
├── check.test.ts               # スナップショット save/load, diff, 破壊的変更
├── dead-code.test.ts           # 入次数ゼロ, エントリポイント除外
├── json-output.test.ts         # 全コマンドの --json 出力
├── status.test.ts              # ヘルスチェック, ノード数クエリ
├── cli.test.ts                 # コマンド登録, ヘルプテキスト
└── mcp-server.test.ts          # formatImpactText, formatQueryText, formatSyncText
```

外部依存はすべてモック (Neo4j, Docker, Claude CLI, fs)。

## Build

```bash
npm run build    # tsup → dist/index.js (CLI) + dist/mcp-server.js (MCP)
npm test         # vitest run
npm run dev      # tsx src/cli/index.ts
npm run mcp      # node dist/mcp-server.js
```

## Tech Stack

- **Runtime**: Node.js ≥20, TypeScript ES2022, ESM
- **Graph DB**: Neo4j (neo4j-driver)
- **AI**: Claude CLI (execa subprocess)
- **MCP**: @modelcontextprotocol/sdk
- **CLI**: commander, chalk, ora
- **Validation**: zod
- **Build**: tsup
- **Test**: vitest
