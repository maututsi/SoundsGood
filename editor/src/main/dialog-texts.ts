// Títulos de los diálogos del sistema que abre el proceso principal, en el
// idioma de Configuración (la interfaz se traduce en renderer/src/i18n).

import type { Language } from '../shared/projects'

export interface DialogTexts {
  chooseSaveFolder: string
  chooseAudio: string
  chooseExportFolder: string
}

const TEXTS: Record<Language, DialogTexts> = {
  'es-MX': {
    chooseSaveFolder: 'Elige dónde guardar tus proyectos',
    chooseAudio: 'Elige uno o más audios',
    chooseExportFolder: 'Elige dónde guardar el audio'
  },
  en: {
    chooseSaveFolder: 'Choose where to save your projects',
    chooseAudio: 'Choose one or more audio files',
    chooseExportFolder: 'Choose where to save the audio'
  }
}

export function dialogTexts(language: Language): DialogTexts {
  return TEXTS[language]
}
