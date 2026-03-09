import { Command } from 'commander'
import chalk from 'chalk'
import { readConfig } from '../../core/config.js'
import { getImpact, ImpactResult } from '../../core/impact/query.js'
import { closeDriver } from '../../neo4j/client.js'

/**
 * Color mapping for each node label in the impact tree display.
 */
const LABEL_COLORS: Record<string, (text: string) => string> = {
  Endpoint: chalk.cyan,
  DBColumn: chalk.yellow,
  DBTable: chalk.yellow,
  JSONSchema: chalk.magenta,
  JSONField: chalk.magenta,
  Function: chalk.blue,
  Test: chalk.green,
  Module: chalk.white,
  Service: chalk.red,
  File: chalk.gray,
}

/**
 * Print the impact analysis result as a chalk-colored tree grouped by label.
 */
export function printImpactTree(result: ImpactResult): void {
  if (!result.startNodeFound) {
    console.log(chalk.red(`No node found matching: ${result.symbol}`))
    return
  }

  if (result.affected.length === 0) {
    console.log(chalk.green(`No downstream impact found for: ${result.symbol}`))
    return
  }

  // Print header
  console.log(chalk.bold(`Impact of: ${result.symbol}`))
  console.log(chalk.gray('─'.repeat(40)))

  // Group nodes by label
  const grouped = new Map<string, typeof result.affected>()
  for (const node of result.affected) {
    const group = grouped.get(node.label) ?? []
    group.push(node)
    grouped.set(node.label, group)
  }

  // Print each label group with colored label header and tree connectors
  for (const [label, nodes] of grouped) {
    const colorFn = LABEL_COLORS[label] ?? chalk.white
    console.log(colorFn(`\n${label} (${nodes.length})`))

    for (let i = 0; i < nodes.length; i++) {
      const isLast = i === nodes.length - 1
      const connector = isLast ? '└──' : '├──'
      console.log(`  ${connector} ${nodes[i].qualifiedName}`)
    }
  }

  // Print total count
  console.log(chalk.gray(`\nTotal affected: ${result.affected.length}`))
}

/**
 * Create the `codegraph impact <symbol>` Commander.js subcommand.
 *
 * Queries the Neo4j graph for all nodes reachable from the given symbol
 * and displays them as a chalk-colored impact tree.
 */
export function makeImpactCommand(): Command {
  const cmd = new Command('impact')
  cmd.description('Show all components affected by a change to a symbol')
  cmd.argument('<symbol>', 'Symbol name or partial name to analyze (uses CONTAINS matching)')

  cmd.action(async (symbol: string) => {
    const opts = cmd.optsWithGlobals<{ json?: boolean }>()

    try {
      await readConfig()
    } catch {
      console.error('CodeGraph not initialized. Run `codegraph init` first.')
      process.exit(1)
    }

    try {
      const result = await getImpact(symbol)
      if (opts.json) {
        console.log(JSON.stringify(result, null, 2))
      } else {
        printImpactTree(result)
      }
    } finally {
      await closeDriver()
    }
  })

  return cmd
}
