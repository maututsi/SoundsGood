// Dónde queda el archivo exportado: nombre válido en Windows y sin pisar uno
// que ya exista en la carpeta ("Episodio 1.wav", "Episodio 1 (2).wav", …).

import { mkdir, readdir } from 'node:fs/promises'
import { extname, isAbsolute, join, parse } from 'node:path'

import type { ExportFormat } from '../../shared/export'
import { toFolderName, uniqueName } from '../projects/names'

/** Limpia el nombre que escribió el usuario (sin extensión). Vacío → "Audio". */
export function exportBaseName(fileName: string): string {
  let name = fileName.trim()
  // Si escribió la extensión del formato ("mezcla.wav"), no se duplica.
  if (['.wav', '.flac', '.ogg'].includes(extname(name).toLowerCase())) name = parse(name).name
  const clean = toFolderName(name)
  // toFolderName usa "Proyecto" cuando no queda nada; para un audio, "Audio".
  return name.replace(/[<>:"/\\|?*\s.]/g, '') === '' ? 'Audio' : clean
}

/**
 * Ruta libre para `fileName` en `folder` con la extensión del formato. Las
 * mayúsculas no cuentan (Windows tampoco las distingue).
 */
export function freeExportPath(
  folder: string,
  fileName: string,
  format: ExportFormat,
  existing: Iterable<string>
): string {
  const extension = `.${format}`
  const taken = [...existing]
    .filter((name) => extname(name).toLowerCase() === extension)
    .map((name) => parse(name).name)
  return join(folder, uniqueName(exportBaseName(fileName), taken) + extension)
}

/** Crea la carpeta si falta y regresa una ruta libre dentro de ella. */
export async function prepareExportPath(
  folder: string,
  fileName: string,
  format: ExportFormat
): Promise<string> {
  if (!isAbsolute(folder)) throw new Error('Elige una carpeta para guardar el archivo.')
  await mkdir(folder, { recursive: true })
  return freeExportPath(folder, fileName, format, await readdir(folder))
}
