// Datos de ejemplo basados en los textos de los mockups.
// createMockData arma un estado completo para las pruebas del renderer.

import type { AppData } from './types'

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export function createMockData(now: Date = new Date()): AppData {
  const ago = (ms: number): Date => new Date(now.getTime() - ms)

  return {
    projects: [
      {
        id: 'p1',
        name: 'Episodio 1',
        durationSeconds: 125,
        modifiedAt: ago(2 * HOUR),
        favorite: true,
        shared: false
      },
      {
        id: 'p2',
        name: 'Episodio 2',
        durationSeconds: 261,
        modifiedAt: ago(5 * HOUR),
        favorite: false,
        shared: true
      },
      {
        id: 'p3',
        name: 'Narración video Edson',
        durationSeconds: 194,
        modifiedAt: ago(7 * DAY),
        favorite: false,
        shared: true
      },
      {
        id: 'p4',
        name: 'Canción para curis',
        durationSeconds: 25,
        modifiedAt: ago(32 * DAY),
        favorite: true,
        shared: false
      },
      {
        id: 'p5',
        name: 'Tarea 3 - Narración del cuento',
        durationSeconds: 724,
        modifiedAt: ago(40 * DAY),
        favorite: false,
        shared: false
      },
      {
        id: 'p6',
        name: 'Entrevista con la directora',
        durationSeconds: 1310,
        modifiedAt: ago(45 * DAY),
        favorite: false,
        shared: true
      },
      {
        id: 'p7',
        name: 'Intro del podcast',
        durationSeconds: 18,
        modifiedAt: ago(60 * DAY),
        favorite: true,
        shared: false
      },
      {
        id: 'p8',
        name: 'Clase de historia - resumen',
        durationSeconds: 402,
        modifiedAt: ago(75 * DAY),
        favorite: false,
        shared: false
      },
      {
        id: 'p9',
        name: 'Mensaje de cumpleaños',
        durationSeconds: 47,
        modifiedAt: ago(90 * DAY),
        favorite: false,
        shared: false
      }
    ],

    trash: [
      {
        id: 't1',
        name: 'Prueba de voz (borrador)',
        kind: 'project',
        durationSeconds: 48,
        deletedAt: ago(1 * HOUR)
      },
      {
        id: 't2',
        name: 'grabacion_sin_titulo.wav',
        kind: 'sound',
        durationSeconds: 72,
        deletedAt: ago(1 * DAY)
      },
      {
        id: 't3',
        name: 'Podcast piloto (versión vieja)',
        kind: 'project',
        durationSeconds: 750,
        deletedAt: ago(14 * DAY)
      },
      {
        id: 't4',
        name: 'ruido_ventilador.m4a',
        kind: 'sound',
        durationSeconds: 20,
        deletedAt: ago(25 * DAY)
      },
      {
        id: 't5',
        name: 'Tono de llamada 2',
        kind: 'project',
        durationSeconds: 25,
        deletedAt: ago(28 * DAY)
      }
    ],
    trashRetentionDays: 30,

    settings: {
      language: 'es-MX',
      appearance: 'auto',
      saveFolder: 'C:\\Users\\jason\\Documents\\SoundsGood',
      autosave: true,
      tooltips: true,
      outputDevice: '',
      inputDevice: ''
    },
    saveFolderLabel: 'Documentos > SoundsGood'
  }
}
