import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/** Lee un JSON. Si el archivo no existe regresa `undefined`; si está dañado, lanza el error. */
export async function readJson(file: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

/**
 * Escribe un JSON de forma atómica: primero a un archivo temporal y luego lo
 * renombra, para que un corte a medias nunca deje el archivo truncado.
 */
export async function writeJsonAtomic(file: string, data: unknown): Promise<void> {
  await mkdir(dirname(file), { recursive: true })
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`
  await writeFile(temporary, JSON.stringify(data, null, 2) + '\n', 'utf8')
  await rename(temporary, file)
}
