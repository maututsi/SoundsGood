// Datos de ejemplo basados en los textos de los mockups.
// createMockData arma un estado completo para las pruebas del renderer.

import type { AppData, Sound } from './types'

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

function sound(id: string, title: string, duration: string, author?: string): Sound {
  const [minutes, seconds] = duration.split(':').map(Number)
  return { id, title, author, durationSeconds: minutes * 60 + seconds }
}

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
    ...createExampleContent(),

    settings: {
      language: 'es-MX',
      appearance: 'auto',
      saveFolder: 'C:\\Users\\jason\\Documents\\SoundsGood',
      autosave: true,
      tooltips: true
    },
    saveFolderLabel: 'Documentos > SoundsGood'
  }
}

/**
 * Usuario y sonidos de ejemplo. La app los usa hasta que exista el backend
 * (etapa 9); proyectos, papelera y configuración ya vienen del disco.
 */
export function createExampleContent(): Pick<AppData, 'user' | 'library' | 'userSounds'> {
  return {
    user: { name: 'Jason Duval' },

    library: [
      {
        id: 'trending',
        title: 'En tendencia',
        sounds: [
          sound('l1', 'Ambientación', '2:05', 'Ernesto León'),
          sound('l2', 'Yara yara phonk', '3:20', 'Emilianosauro'),
          sound('l3', 'Goofy ahh sound', '0:07', 'keit'),
          sound('l4', 'Jumper', '4:08', 'Waterflame'),
          sound('l5', 'Lluvia suave', '5:12', 'Marina Solís'),
          sound('l6', 'Aplausos', '0:09', 'Estudio Norte'),
          sound('l7', 'Campanita', '0:03', 'keit'),
          sound('l8', 'Suspenso', '1:40', 'Ernesto León')
        ]
      },
      {
        id: 'background',
        title: 'Música de fondo',
        sounds: [
          sound('l9', 'Jazz sensual', '12:44', 'Gerardo Urban'),
          sound('l10', 'Elevator Music', '8:36', 'Kevin McLeod'),
          sound('l11', 'Cero supuestos', '0:59', 'Dream Team Software'),
          sound('l12', 'On & on', '4:50', 'Cartoon & Jéja'),
          sound('l13', 'Lo-fi para estudiar', '3:33', 'Marina Solís'),
          sound('l14', 'Piano tranquilo', '2:48', 'Estudio Norte')
        ]
      },
      {
        id: 'effects',
        title: 'Efectos',
        sounds: [
          sound('l15', 'Click', '0:01', 'Estudio Norte'),
          sound('l16', 'Puerta', '0:02', 'Estudio Norte'),
          sound('l17', 'Teléfono', '0:04', 'keit'),
          sound('l18', 'Risas', '0:06', 'Emilianosauro')
        ]
      }
    ],

    userSounds: {
      unpublished: [
        sound('u1', 'One vs All', '1:23'),
        sound('u2', 'Intro nueva', '0:21'),
        sound('u3', 'Proyectadas', '0:17'),
        sound('u4', 'Click', '0:02'),
        sound('u5', 'Cierre del episodio', '0:35')
      ],
      published: [sound('u6', 'Intro del podcast', '0:18', 'Jason Duval')]
    }
  }
}
