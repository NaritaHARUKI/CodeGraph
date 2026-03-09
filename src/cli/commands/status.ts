import { Command } from 'commander'
import chalk from 'chalk'
import { getDriver, closeDriver } from '../../neo4j/client.js'
import { readConfig } from '../../core/config.js'

export function makeStatusCommand(): Command {
  const cmd = new Command('status')
  cmd.description('Show Neo4j health, indexed node count, and sync status')

  cmd.action(async () => {
    const opts = cmd.optsWithGlobals<{ json?: boolean }>()

    // Check for config file first
    let config
    try {
      config = await readConfig()
    } catch {
      console.error('CodeGraph not initialized. Run `codegraph init` first.')
      process.exit(1)
    }

    const separator = '─'.repeat(32)

    const driver = await getDriver()
    try {
      await driver.verifyConnectivity()

      // Get total node count
      const countResult = await driver.executeQuery(
        'MATCH (n) RETURN count(n) AS total'
      )
      const totalNodes = Number(countResult.records[0].get('total') as bigint)

      if (opts.json) {
        console.log(JSON.stringify({ status: 'connected', uri: config.neo4j.uri, nodes: totalNodes }))
      } else {
        console.log('')
        console.log(chalk.bold('CodeGraph Status'))
        console.log(separator)
        console.log(`  ${chalk.green('●')} Neo4j: ${chalk.green('Connected')}`)
        console.log(`  URI:   ${config.neo4j.uri}`)
        console.log(`  Nodes: ${totalNodes}`)
        console.log(`  Sync:  Not synced yet`)
        console.log(separator)
        console.log('')
      }
    } catch (err) {
      if (opts.json) {
        console.log(JSON.stringify({
          status: 'disconnected',
          uri: config.neo4j.uri,
          error: err instanceof Error ? err.message : String(err),
        }))
      } else {
        console.log('')
        console.log(chalk.bold('CodeGraph Status'))
        console.log(separator)
        console.log(`  ${chalk.red('●')} Neo4j: ${chalk.red('Disconnected')}`)
        console.log(`  URI:   ${config.neo4j.uri}`)
        console.log(`  Run \`codegraph init\` to start Neo4j.`)
        console.log(separator)
        console.log('')
      }
    } finally {
      await closeDriver()
    }
  })

  return cmd
}
