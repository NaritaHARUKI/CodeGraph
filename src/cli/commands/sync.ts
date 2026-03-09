import { Command } from 'commander'
import ora from 'ora'
import { readConfig } from '../../core/config.js'
import { syncProject } from '../../core/sync/pipeline.js'
import { closeDriver } from '../../neo4j/client.js'

/**
 * Create the `codegraph sync` Commander.js subcommand.
 *
 * Reads project config, runs the full sync pipeline with progress spinner,
 * and displays a summary of scanned/parsed/skipped/deleted/errors counts.
 */
export function makeSyncCommand(): Command {
  const cmd = new Command('sync')
  cmd.description('Parse all project files and sync them to the Neo4j graph')

  cmd.action(async () => {
    const opts = cmd.optsWithGlobals<{ json?: boolean }>()

    let config
    try {
      config = await readConfig()
    } catch {
      console.error('CodeGraph not initialized. Run `codegraph init` first.')
      process.exit(1)
    }

    // When --json is set, suppress spinner to avoid contaminating stdout
    const spinner = opts.json ? null : ora('Syncing project...').start()

    try {
      const result = await syncProject(config, (file) => {
        if (spinner) {
          spinner.text = 'Syncing: ' + file.split('/').pop()
        }
      })

      if (opts.json) {
        console.log(JSON.stringify(result, null, 2))
      } else {
        spinner?.succeed('Sync complete')
        console.log(`
  Scanned: ${result.scanned}
  Parsed:  ${result.parsed}
  Skipped: ${result.skipped}
  Deleted: ${result.deleted}
  Errors:  ${result.errors}
`)
      }
    } catch (err) {
      spinner?.fail('Sync failed')
      console.error(err instanceof Error ? err.message : String(err))
      process.exit(1)
    } finally {
      await closeDriver()
    }
  })

  return cmd
}
