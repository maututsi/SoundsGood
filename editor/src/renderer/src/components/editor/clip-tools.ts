import type { MessageKey } from '../../i18n'

/** Herramientas del clip que se abren desde la barra (Cortar actúa directo). */
export type ClipTool = 'volume' | 'fade' | 'effects' | 'speed'

/** Nombre de cada herramienta (clave de traducción). */
export const CLIP_TOOL_TITLES: Record<ClipTool, MessageKey> = {
  volume: 'tools.volume',
  fade: 'tools.fade',
  effects: 'tools.effects',
  speed: 'tools.speed'
}

/** Consejo de cada herramienta al pasar el cursor. */
export const CLIP_TOOL_TIPS: Record<ClipTool, MessageKey> = {
  volume: 'tips.volume',
  fade: 'tips.fade',
  effects: 'tips.effects',
  speed: 'tips.speed'
}
