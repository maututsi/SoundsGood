/** Ruta de la página de un proyecto. */
export function projectPath(projectId: string): string {
  return `/proyecto/${projectId}`
}

/** "Compartir tu audio" de un proyecto. */
export function exportPath(projectId: string): string {
  return `/proyecto/${projectId}/exportar`
}
