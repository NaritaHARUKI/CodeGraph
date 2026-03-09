import { Command } from 'commander'
import chalk from 'chalk'
import { readConfig } from '../../core/config.js'
import { getDeadCode } from '../../core/dead-code/query.js'
import { closeDriver } from '../../neo4j/client.js'

/**
 * Color mapping for each node label in the dead-code display.
 * Reuses the same palette as the impact tree.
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
 * Create the `codegraph dead-code` Commander.js subcommand.
 *
 * Returns all nodes with zero incoming edges (unused code candidates),
 * excluding entry-point labels (Endpoint, Service, Test, File).
 */
export function makeDeadCodeCommand(): Command {
  const cmd = new Command('dead-code')
  cmd.description('List nodes with zero incoming edges (unused code candidates)')

  cmd.action(async () => {
    const opts = cmd.optsWithGlobals<{ json?: boolean }>()

    try {
      await readConfig()
    } catch {
      console.error('CodeGraph not initialized. Run `codegraph init` first.')
      process.exit(1)
    }

    try {
      const result = await getDeadCode()

      if (opts.json) {
        console.log(JSON.stringify(result, null, 2))
      } else {
        if (result.nodes.length === 0) {
          console.log(chalk.green('No dead code detected.'))
          return
        }

        // Group by label for organized display
        const grouped = new Map<string, typeof result.nodes>()
        for (const node of result.nodes) {
          const group = grouped.get(node.label) ?? []
          group.push(node)
          grouped.set(node.label, group)
        }

        console.log(chalk.bold('Dead Code (zero incoming edges):'))
        console.log(chalk.gray('─'.repeat(40)))

        for (const [label, nodes] of grouped) {
          const colorFn = LABEL_COLORS[label] ?? chalk.white
          console.log(colorFn(`\n${label} (${nodes.length})`))

          for (let i = 0; i < nodes.length; i++) {
            const isLast = i === nodes.length - 1
            const connector = isLast ? '└──' : '├──'
            console.log(`  ${connector} ${nodes[i].qualifiedName}`)
          }
        }

        console.log(chalk.gray(`\nTotal dead code candidates: ${result.nodes.length}`))
      }
    } finally {
      await closeDriver()
    }
  })

  return cmd
}
