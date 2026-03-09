import { describe, it, expect } from 'vitest'
import {
  NodeSchema,
  EdgeSchema,
  GraphExtractionSchema,
  NODE_LABELS,
  EDGE_TYPES,
} from '../src/core/parser/schema.js'

describe('NODE_LABELS', () => {
  it('contains exactly 10 node label types', () => {
    expect(NODE_LABELS).toHaveLength(10)
  })

  it('contains all expected node labels', () => {
    const expected = [
      'Service',
      'Module',
      'Endpoint',
      'Function',
      'JSONSchema',
      'JSONField',
      'DBTable',
      'DBColumn',
      'File',
      'Test',
    ]
    expect(NODE_LABELS).toEqual(expect.arrayContaining(expected))
  })
})

describe('EDGE_TYPES', () => {
  it('contains exactly 11 edge types', () => {
    expect(EDGE_TYPES).toHaveLength(11)
  })

  it('contains all expected edge types', () => {
    const expected = [
      'CALLS',
      'RETURNS',
      'READS',
      'WRITES',
      'USES_SCHEMA',
      'USES_TABLE',
      'USES_COLUMN',
      'IMPORTS',
      'TESTS',
      'HAS_FIELD',
      'MAPS_TO',
    ]
    expect(EDGE_TYPES).toEqual(expect.arrayContaining(expected))
  })
})

describe('NodeSchema', () => {
  it('accepts valid node with label "Endpoint"', () => {
    const result = NodeSchema.safeParse({
      id: 'src/api/users.ts::getUser',
      label: 'Endpoint',
      qualifiedName: 'getUser',
    })
    expect(result.success).toBe(true)
  })

  it('accepts valid node for each of the 10 labels', () => {
    for (const label of NODE_LABELS) {
      const result = NodeSchema.safeParse({
        id: `src/file.ts::symbol`,
        label,
        qualifiedName: 'symbol',
      })
      expect(result.success, `Expected label "${label}" to be accepted`).toBe(true)
    }
  })

  it('rejects node with unknown label "Controller"', () => {
    const result = NodeSchema.safeParse({
      id: 'src/api/users.ts::getUser',
      label: 'Controller',
      qualifiedName: 'getUser',
    })
    expect(result.success).toBe(false)
  })

  it('rejects node with extra property "lineNumber" (strictObject)', () => {
    const result = NodeSchema.safeParse({
      id: 'src/api/users.ts::getUser',
      label: 'Endpoint',
      qualifiedName: 'getUser',
      lineNumber: 42,
    })
    expect(result.success).toBe(false)
  })

  it('rejects node id without "::" separator', () => {
    const result = NodeSchema.safeParse({
      id: 'src/api/users.ts/getUser',
      label: 'Endpoint',
      qualifiedName: 'getUser',
    })
    expect(result.success).toBe(false)
  })

  it('rejects node id that is just "::"', () => {
    const result = NodeSchema.safeParse({
      id: '::',
      label: 'Endpoint',
      qualifiedName: 'getUser',
    })
    expect(result.success).toBe(false)
  })

  it('rejects node id with nothing before "::"', () => {
    const result = NodeSchema.safeParse({
      id: '::symbol',
      label: 'Endpoint',
      qualifiedName: 'getUser',
    })
    expect(result.success).toBe(false)
  })

  it('rejects node id with nothing after "::"', () => {
    const result = NodeSchema.safeParse({
      id: 'src/file.ts::',
      label: 'Endpoint',
      qualifiedName: 'getUser',
    })
    expect(result.success).toBe(false)
  })
})

describe('EdgeSchema', () => {
  it('accepts valid edge with type "CALLS"', () => {
    const result = EdgeSchema.safeParse({
      fromId: 'src/api/users.ts::getUser',
      toId: 'src/db/users.ts::findUser',
      type: 'CALLS',
    })
    expect(result.success).toBe(true)
  })

  it('accepts valid edge for each of the 11 types', () => {
    for (const type of EDGE_TYPES) {
      const result = EdgeSchema.safeParse({
        fromId: 'src/file.ts::from',
        toId: 'src/file.ts::to',
        type,
      })
      expect(result.success, `Expected edge type "${type}" to be accepted`).toBe(true)
    }
  })

  it('rejects edge with unknown type "DEPENDS_ON"', () => {
    const result = EdgeSchema.safeParse({
      fromId: 'src/api/users.ts::getUser',
      toId: 'src/db/users.ts::findUser',
      type: 'DEPENDS_ON',
    })
    expect(result.success).toBe(false)
  })

  it('rejects edge with extra property (strictObject)', () => {
    const result = EdgeSchema.safeParse({
      fromId: 'src/api/users.ts::getUser',
      toId: 'src/db/users.ts::findUser',
      type: 'CALLS',
      weight: 1,
    })
    expect(result.success).toBe(false)
  })
})

describe('GraphExtractionSchema', () => {
  it('validates a complete {nodes, edges} object', () => {
    const result = GraphExtractionSchema.safeParse({
      nodes: [
        {
          id: 'src/api/users.ts::getUser',
          label: 'Endpoint',
          qualifiedName: 'getUser',
        },
        {
          id: 'src/db/users.ts::findUser',
          label: 'Function',
          qualifiedName: 'findUser',
        },
      ],
      edges: [
        {
          fromId: 'src/api/users.ts::getUser',
          toId: 'src/db/users.ts::findUser',
          type: 'CALLS',
        },
      ],
    })
    expect(result.success).toBe(true)
  })

  it('rejects invalid payload with unknown node label', () => {
    const result = GraphExtractionSchema.safeParse({
      nodes: [
        {
          id: 'src/api/users.ts::getUser',
          label: 'Controller',
          qualifiedName: 'getUser',
        },
      ],
      edges: [],
    })
    expect(result.success).toBe(false)
  })

  it('rejects invalid payload with unknown edge type', () => {
    const result = GraphExtractionSchema.safeParse({
      nodes: [],
      edges: [
        {
          fromId: 'src/file.ts::a',
          toId: 'src/file.ts::b',
          type: 'DEPENDS_ON',
        },
      ],
    })
    expect(result.success).toBe(false)
  })

  it('accepts empty nodes and edges arrays', () => {
    const result = GraphExtractionSchema.safeParse({
      nodes: [],
      edges: [],
    })
    expect(result.success).toBe(true)
  })
})
