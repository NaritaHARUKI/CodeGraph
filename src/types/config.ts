export interface CodeGraphConfig {
  version: '1'
  neo4j: {
    uri: string
    user: string
    database: string
  }
  exclude: string[]
}

export const DEFAULT_CONFIG: CodeGraphConfig = {
  version: '1',
  neo4j: {
    uri: 'bolt://localhost:7687',
    user: 'neo4j',
    database: 'neo4j',
  },
  exclude: [
    '.git/**',
    'node_modules/**',
    'dist/**',
    '**/*.env',
    '**/*.pem',
    '**/*.key',
  ],
}
