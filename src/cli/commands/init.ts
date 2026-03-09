import { Command } from 'commander'
import ora from 'ora'
import { checkDocker, startNeo4j, waitForNeo4j } from '../../docker/manager.js'
import { initSchema } from '../../neo4j/schema.js'
import { writeConfig } from '../../core/config.js'
import { closeDriver } from '../../neo4j/client.js'

/**
 * Build and return the `codegraph init` command.
 *
 * Runs 5 sequential stages:
 *   1. Check Docker is available and running
 *   2. Start (or reuse) the Neo4j container
 *   3. Wait for Neo4j Bolt connectivity
 *   4. Initialize graph schema (10 node types, 20 constraints)
 *   5. Write .codegraph.json config file
 */
export function makeInitCommand(): Command {
  const cmd = new Command('init')

  cmd
    .description('Initialize CodeGraph: start Neo4j via Docker and verify connectivity')
    .action(async () => {
      // Stage 1: Check Docker
      const dockerSpinner = ora('Checking Docker...').start()
      try {
        await checkDocker()
        dockerSpinner.succeed('Docker is running')
      } catch (err) {
        dockerSpinner.fail('Docker check failed')
        const message = err instanceof Error ? err.message : String(err)
        console.error(`\nError: ${message}`)
        process.exit(1)
      }

      // Stage 2: Start Neo4j container
      const containerSpinner = ora('Starting Neo4j container...').start()
      try {
        await startNeo4j()
        containerSpinner.succeed('Neo4j container started (codegraph-neo4j)')
      } catch (err) {
        containerSpinner.fail('Failed to start Neo4j container')
        const message = err instanceof Error ? err.message : String(err)
        console.error(`\nError: ${message}`)
        process.exit(1)
      }

      // Stage 3: Wait for Neo4j to be ready
      const readySpinner = ora('Waiting for Neo4j to be ready...').start()
      try {
        await waitForNeo4j()
        readySpinner.succeed('Neo4j is ready (bolt://localhost:7687)')
      } catch (err) {
        readySpinner.fail('Neo4j did not become ready in time')
        const message = err instanceof Error ? err.message : String(err)
        console.error(`\nError: ${message}`)
        process.exit(1)
      }

      // Write config before initSchema so getDriver() can read connection settings.
      // The config records the default connection info that was just established.
      try {
        await writeConfig()
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        console.error(`\nError: Failed to write config file: ${message}`)
        process.exit(1)
      }

      // Stage 4: Initialize graph schema
      const schemaSpinner = ora('Initializing graph schema...').start()
      try {
        await initSchema()
        await closeDriver()
        schemaSpinner.succeed('Graph schema initialized (10 node types, 20 constraints)')
      } catch (err) {
        schemaSpinner.fail('Failed to initialize graph schema')
        const message = err instanceof Error ? err.message : String(err)
        console.error(`\nError: ${message}`)
        process.exit(1)
      }

      // Stage 5: Confirm config written
      console.log('\nCodeGraph initialized successfully.')
      console.log('Config written to .codegraph.json')
      console.log('Run `codegraph status` to verify.')
    })

  return cmd
}
