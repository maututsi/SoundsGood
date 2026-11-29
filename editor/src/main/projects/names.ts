// Nombres de proyectos y de sus carpetas en disco.

export const PROJECT_EXTENSION = '.sgproj'
export const DEFAULT_PROJECT_NAME = 'Proyecto sin título'
export const MAX_NAME_LENGTH = 120

const MAX_FOLDER_LENGTH = 100
const RESERVED_WINDOWS_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

/**
 * Convierte el nombre de un proyecto en un nombre de carpeta válido en Windows:
 * quita caracteres prohibidos, puntos y espacios al final, evita nombres
 * reservados (CON, NUL…) y limita el largo.
 */
export function toFolderName(projectName: string): string {
  let name = projectName
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_FOLDER_LENGTH)
    .replace(/[. ]+$/, '')

  if (name === '') name = 'Proyecto'
  if (RESERVED_WINDOWS_NAMES.test(name)) name = `${name}_`
  return name
}

/**
 * Regresa `base` si no está tomado, o `base (2)`, `base (3)`… La comparación
 * ignora mayúsculas porque el sistema de archivos de Windows también lo hace.
 */
export function uniqueName(
  base: string,
  taken: Iterable<string>,
  format = (n: number) => `${base} (${n})`
): string {
  const lower = new Set([...taken].map((name) => name.toLocaleLowerCase('es-MX')))
  if (!lower.has(base.toLocaleLowerCase('es-MX'))) return base
  let n = 2
  while (lower.has(format(n).toLocaleLowerCase('es-MX'))) n++
  return format(n)
}

/** "Proyecto sin título", "Proyecto sin título 2"… según los nombres que ya existen. */
export function nextDefaultName(existingNames: Iterable<string>): string {
  return uniqueName(DEFAULT_PROJECT_NAME, existingNames, (n) => `${DEFAULT_PROJECT_NAME} ${n}`)
}

/** Valida y limpia un nombre escrito por el usuario. Lanza un error si no sirve. */
export function normalizeProjectName(name: string): string {
  const clean = name.replace(/\s+/g, ' ').trim()
  if (clean === '') throw new Error('El nombre del proyecto no puede quedar vacío.')
  if (clean.length > MAX_NAME_LENGTH) {
    throw new Error(`El nombre del proyecto puede tener hasta ${MAX_NAME_LENGTH} caracteres.`)
  }
  return clean
}
