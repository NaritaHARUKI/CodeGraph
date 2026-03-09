import { z } from 'zod'
import {
  GraphExtractionSchema,
  NodeSchema,
  EdgeSchema,
} from '../core/parser/schema.js'

export type GraphData = z.infer<typeof GraphExtractionSchema>
export type GraphNode = z.infer<typeof NodeSchema>
export type GraphEdge = z.infer<typeof EdgeSchema>
