import { Command } from 'commander'
import chalk from 'chalk'
import { readConfig } from '../../core/config.js'
import { captureSnapshot, diffSnapshots } from '../../core/check/diff.js'
import { saveSnapshot, loadSnapshot } from '../../core/check/snapshot.js'
import { closeDriver } from '../../neo4j/client.js'

/**
 * Create the `codegraph check` Commander.js subcommand.
 *
 * With --save-baseline: captures the current graph and writes .codegraph-baseline.json.
 * Without --save-baseline: loads the saved baseline, captures live graph, diffs them,
 * reports removed nodes/edges, and exits 1 if any breaking changes are found (CI-safe).
 */
export function makeCheckCommand(): Command {
  const cmd = new Command('check')
  cmd.description('Detect breaking changes against a saved baseline')
  cmd.option('--save-baseline', 'Capture current graph as new baseline')

  cmd.action(async () => {
    const opts = cmd.optsWithGlobals<{ json?: boolean }>()
    const localOpts = cmd.opts<{ saveBaseline?: boolean }>()

    try {
      await readConfig()
    } catch {
      console.error('CodeGraph not initialized. Run `codegraph init` first.')
      process.exit(1)
    }

    try {
      if (localOpts.saveBaseline) {
        // Capture and save baseline
        const snapshot = await captureSnapshot()
        await saveSnapshot(snapshot)

        if (opts.json) {
          console.log(JSON.stringify({ saved: true, snapshot }, null, 2))
        } else {
          console.log(
            chalk.green(
              `Baseline saved: ${snapshot.nodeIds.length} nodes, ${snapshot.edgeFingerprints.length} edges`
            )
          )
        }
        return
      }

      // Load existing baseline
      const baseline = await loadSnapshot()
      if (baseline === null) {
        console.error('No baseline found. Run codegraph check --save-baseline first.')
        process.exit(1)
      }

      // Capture live graph and diff
      const live = await captureSnapshot()
      const breaking = diffSnapshots(baseline, live)

      if (opts.json) {
        console.log(
          JSON.stringify({ breaking, hasBreakingChanges: breaking.length > 0 }, null, 2)
        )
      } else {
        if (breaking.length === 0) {
          console.log(chalk.green('No breaking changes detected.'))
        } else {
          console.log(
            chalk.red(`${breaking.length} breaking change${breaking.length > 1 ? 's' : ''} detected:`)
          )
          console.log(chalk.gray('─'.repeat(40)))
          for (const change of breaking) {
            const prefix =
              change.type === 'removed_node'
                ? chalk.red('[removed_node]')
                : chalk.yellow('[removed_edge]')
            console.log(`  ${prefix} ${change.description}`)
          }
        }
      }

      if (breaking.length > 0) {
        process.exit(1)
      }
    } finally {
      await closeDriver()
    }
  })

  return cmd
}
