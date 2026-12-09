/** Ruta de la página de un proyecto. */
export function projectPath(projectId: string): string {
  return `/proyecto/${projectId}`
}

/** "Compartir tu audio" de un proyecto. */
export function exportPath(projectId: string): string {
  return `/proyecto/${projectId}/exportar`
}

/** "Cuenta y configuración" abierta en la pestaña Mi cuenta. */
export const ACCOUNT_SECTION_PATH = '/cuenta?seccion=mi-cuenta'
