import { Command } from 'commander'
import chalk from 'chalk'
import ora from 'ora'
import { readConfig } from '../../core/config.js'
import { nlQuery } from '../../core/query/nl-query.js'
import { closeDriver } from '../../neo4j/client.js'

/**
 * Create the `codegraph query` Commander.js subcommand.
 *
 * Sends a natural language question to Claude CLI, receives a Cypher query,
 * validates it for safety (no mutations), and executes it against Neo4j.
 */
export function makeQueryCommand(): Command {
  const cmd = new Command('query')
  cmd.description('Search the graph using natural language')
  cmd.argument('<question>', 'Natural language question about your codebase')

  cmd.action(async (question: string) => {
    const opts = cmd.optsWithGlobals<{ json?: boolean }>()

    try {
      await readConfig()
    } catch {
      console.error('CodeGraph not initialized. Run `codegraph init` first.')
      process.exit(1)
    }

    const spinner = opts.json ? null : ora('Querying graph...').start()

    try {
      const result = await nlQuery(question)

      if (result.error) {
        spinner?.fail(result.error)
        if (opts.json) {
          console.log(JSON.stringify(result, null, 2))
        }
        return
      }

      if (opts.json) {
        console.log(JSON.stringify(result, null, 2))
      } else {
        spinner?.succeed('Query complete')
        console.log()
        console.log(chalk.bold('Generated Cypher:'))
        console.log(chalk.gray(result.cypher))
        console.log()

        if (result.records.length === 0) {
          console.log(chalk.yellow('No results found.'))
        } else {
          console.log(chalk.bold(`Results (${result.records.length}):`))
          console.log(chalk.gray('─'.repeat(40)))
          for (const record of result.records) {
            const pairs = Object.entries(record)
              .map(([k, v]) => `${chalk.cyan(k)}: ${String(v)}`)
              .join('  ')
            console.log(`  ${pairs}`)
          }
        }
      }
    } finally {
      await closeDriver()
    }
  })

  return cmd
}
