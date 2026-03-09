import { defineConfig } from 'tsup'

export default defineConfig({
  entry: {
    index: 'src/cli/index.ts',
    'mcp-server': 'src/mcp/server.ts',
  },
  format: ['esm'],
  banner: {
    js: '#!/usr/bin/env node',
  },
  clean: true,
  dts: false,
  target: 'node20',
})
