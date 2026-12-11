/** Id del título de una sección de sonidos (la sección se nombra con él). */
export function shelfHeadingId(title: string): string {
  return `shelf-${title.replace(/\s+/g, '-').toLocaleLowerCase('es-MX')}`
}
