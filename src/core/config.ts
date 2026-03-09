import { readFile, writeFile } from 'fs/promises'
import { join } from 'path'
import { CodeGraphConfig, DEFAULT_CONFIG } from '../types/config.js'

const CONFIG_FILE = '.codegraph.json'

export async function writeConfig(dir: string = process.cwd()): Promise<void> {
  const filePath = join(dir, CONFIG_FILE)
  await writeFile(filePath, JSON.stringify(DEFAULT_CONFIG, null, 2), 'utf-8')
}

export async function readConfig(dir: string = process.cwd()): Promise<CodeGraphConfig> {
  const filePath = join(dir, CONFIG_FILE)
  try {
    const content = await readFile(filePath, 'utf-8')
    return JSON.parse(content) as CodeGraphConfig
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(
        `Config file not found: ${filePath}. Run "codegraph init" to create a .codegraph.json file.`
      )
    }
    throw err
  }
}
