import Dockerode from 'dockerode'
import { execa } from 'execa'

export const CONTAINER_NAME = 'codegraph-neo4j'
export const NEO4J_IMAGE = 'neo4j:community'
export const NEO4J_BOLT_PORT = 7687
export const NEO4J_HTTP_PORT = 7474
export const NEO4J_PASSWORD = 'codegraph-local'
const VOLUME_NAME = 'codegraph-neo4j-data'

/**
 * Resolve the Docker socket path from the active Docker context.
 * Falls back to /var/run/docker.sock if context resolution fails.
 */
async function resolveDockerSocket(): Promise<string> {
  try {
    const result = await execa('docker', ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'], {
      timeout: 5000,
    })
    const host = result.stdout.trim()
    if (host.startsWith('unix://')) {
      return host.slice('unix://'.length)
    }
  } catch {
    // Fall back to default
  }
  return '/var/run/docker.sock'
}

let _docker: Dockerode | null = null

async function getDocker(): Promise<Dockerode> {
  if (_docker === null) {
    const socketPath = await resolveDockerSocket()
    _docker = new Dockerode({ socketPath })
  }
  return _docker
}

/**
 * Verify Docker is available and running.
 * Throws with a clear message if Docker is not installed or not running.
 */
export async function checkDocker(): Promise<void> {
  try {
    // Use Docker CLI to check availability (handles contexts/Colima/Desktop)
    await execa('docker', ['info'], { timeout: 10_000 })
  } catch (err) {
    const error = err as NodeJS.ErrnoException & { exitCode?: number }
    if (error.code === 'ENOENT') {
      throw new Error(
        'Docker is not installed. Install from https://docs.docker.com/get-docker/'
      )
    }
    // Docker CLI exists but daemon is not running
    throw new Error(
      'Docker is installed but not running. Start Docker Desktop or the Docker daemon.'
    )
  }
}

/**
 * Start the Neo4j container. If it already exists and is running, return early.
 * If it exists and is stopped, start it. Otherwise pull the image and create it.
 */
export async function startNeo4j(): Promise<void> {
  const docker = await getDocker()

  // Try to get existing container
  try {
    const container = docker.getContainer(CONTAINER_NAME)
    const info = await container.inspect()

    if (info.State.Running) {
      // Already running — nothing to do
      return
    }

    // Exists but stopped — start it
    await container.start()
    return
  } catch (err) {
    const error = err as { statusCode?: number }
    if (error.statusCode !== 404) {
      throw err
    }
    // 404 = container does not exist — create it
  }

  // Pre-create named volume (idempotent)
  try {
    await docker.createVolume({ Name: VOLUME_NAME })
  } catch (_err) {
    // Volume may already exist — that's fine
  }

  // Pull the image
  await pullImage(docker, NEO4J_IMAGE)

  // Create and start the container
  const container = await docker.createContainer({
    Image: NEO4J_IMAGE,
    name: CONTAINER_NAME,
    Env: [
      `NEO4J_AUTH=neo4j/${NEO4J_PASSWORD}`,
      'NEO4J_PLUGINS=[]',
    ],
    HostConfig: {
      PortBindings: {
        [`${NEO4J_BOLT_PORT}/tcp`]: [{ HostPort: String(NEO4J_BOLT_PORT) }],
        [`${NEO4J_HTTP_PORT}/tcp`]: [{ HostPort: String(NEO4J_HTTP_PORT) }],
      },
      Binds: [`${VOLUME_NAME}:/data`],
    },
    ExposedPorts: {
      [`${NEO4J_BOLT_PORT}/tcp`]: {},
      [`${NEO4J_HTTP_PORT}/tcp`]: {},
    },
  })

  await container.start()
}

/**
 * Pull a Docker image and wait for completion.
 */
function pullImage(docker: Dockerode, image: string): Promise<void> {
  return new Promise((resolve, reject) => {
    docker.pull(image, (err: Error | null, stream: NodeJS.ReadableStream) => {
      if (err) {
        reject(err)
        return
      }
      docker.modem.followProgress(stream, (err: Error | null) => {
        if (err) reject(err)
        else resolve()
      })
    })
  })
}

/**
 * Wait for Neo4j to accept Bolt connections.
 * Polls driver.verifyConnectivity() up to maxAttempts times with intervalMs between attempts.
 */
export async function waitForNeo4j(
  maxAttempts = 30,
  intervalMs = 2000
): Promise<void> {
  const neo4j = await import('neo4j-driver')
  const driver = neo4j.default.driver(
    `bolt://localhost:${NEO4J_BOLT_PORT}`,
    neo4j.default.auth.basic('neo4j', NEO4J_PASSWORD)
  )

  let lastError: Error | null = null

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await driver.verifyConnectivity()
      await driver.close()
      return
    } catch (err) {
      lastError = err as Error
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, intervalMs))
      }
    }
  }

  await driver.close()
  throw new Error(
    `Neo4j did not become ready after ${maxAttempts} attempts (${(maxAttempts * intervalMs) / 1000}s). Last error: ${lastError?.message}`
  )
}
