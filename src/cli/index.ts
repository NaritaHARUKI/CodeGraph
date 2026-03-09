import { Command } from 'commander'
import { makeInitCommand } from './commands/init.js'
import { makeStatusCommand } from './commands/status.js'
import { makeSyncCommand } from './commands/sync.js'
import { makeImpactCommand } from './commands/impact.js'
import { makeDeadCodeCommand } from './commands/dead-code.js'
import { makeQueryCommand } from './commands/query.js'
import { makeCheckCommand } from './commands/check.js'

const program = new Command()

program
  .name('codegraph')
  .description('AI-native code dependency graph for impact analysis')
  .version('0.1.0')
  .option('--json', 'machine-readable JSON output (for CI pipelines)')

program.addCommand(makeInitCommand())
program.addCommand(makeStatusCommand())
program.addCommand(makeSyncCommand())
program.addCommand(makeImpactCommand())
program.addCommand(makeDeadCodeCommand())
program.addCommand(makeQueryCommand())
program.addCommand(makeCheckCommand())

program.parseAsync(process.argv).catch((err: Error) => {
  console.error(err.message)
  process.exit(1)
})
