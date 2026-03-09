import { z } from 'zod'

export const NODE_LABELS = [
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
] as const

export const EDGE_TYPES = [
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
] as const

export const NodeSchema = z.strictObject({
  id: z.string().regex(/^.+::.+$/, 'Node id must be in format "filePath::symbolName"'),
  label: z.enum(NODE_LABELS),
  qualifiedName: z.string(),
})

export const EdgeSchema = z.strictObject({
  fromId: z.string(),
  toId: z.string(),
  type: z.enum(EDGE_TYPES),
})

export const GraphExtractionSchema = z.strictObject({
  nodes: z.array(NodeSchema),
  edges: z.array(EdgeSchema),
})
