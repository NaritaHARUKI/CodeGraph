import { Command } from 'commander'

const program = new Command()

program
  .name('codegraph')
  .description('AI-native code dependency graph for impact analysis')
  .version('0.1.0')

program.parseAsync(process.argv).catch((err: Error) => {
  console.error(err.message)
  process.exit(1)
})
