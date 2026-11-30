/** Herramientas del clip que se abren desde la barra (Cortar actúa directo). */
export type ClipTool = 'volume' | 'fade' | 'effects' | 'speed'

export const CLIP_TOOL_TITLES: Record<ClipTool, string> = {
  volume: 'Volumen',
  fade: 'Desvanecer',
  effects: 'Efectos',
  speed: 'Velocidad'
}
