import { Command } from 'commander'
import { makeInitCommand } from './commands/init.js'
import { makeStatusCommand } from './commands/status.js'
import { makeSyncCommand } from './commands/sync.js'

const program = new Command()

program
  .name('codegraph')
  .description('AI-native code dependency graph for impact analysis')
  .version('0.1.0')

program.addCommand(makeInitCommand())
program.addCommand(makeStatusCommand())
program.addCommand(makeSyncCommand())

program.parseAsync(process.argv).catch((err: Error) => {
  console.error(err.message)
  process.exit(1)
})
