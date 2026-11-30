// Tipos y textos de "Compartir tu audio" (etapa 8), compartidos entre el proceso
// principal y el renderer.

export type ExportFormat = 'wav' | 'flac' | 'ogg'

/** Los tres niveles del mockup. */
export type ExportQuality = 'light' | 'recommended' | 'maximum'

export const EXPORT_FORMATS: ExportFormat[] = ['wav', 'flac', 'ogg']
export const EXPORT_QUALITIES: ExportQuality[] = ['light', 'recommended', 'maximum']

export const FORMAT_NAMES: Record<ExportFormat, string> = {
  wav: 'WAV',
  flac: 'FLAC',
  ogg: 'OGG (Vorbis)'
}

export const QUALITY_NAMES: Record<ExportQuality, string> = {
  light: 'Ligera',
  recommended: 'Recomendada',
  maximum: 'Máxima'
}

/**
 * Lo que significa cada nivel en cada formato (lo mismo que hace el motor en
 * audio/export/exporter.cpp): bitrate en OGG, profundidad de bits en WAV y FLAC.
 */
export function qualityDetail(format: ExportFormat, quality: ExportQuality): string {
  if (format === 'ogg')
    return { light: '128 kbps', recommended: '192 kbps', maximum: '256 kbps' }[quality]
  if (format === 'wav')
    return { light: '16 bits', recommended: '24 bits', maximum: '32 bits flotante' }[quality]
  return { light: '16 bits', recommended: '24 bits', maximum: '24 bits · compresión máxima' }[
    quality
  ]
}

/** Tamaño aproximado, en bytes, de cada nivel de un formato. */
export type ExportSizes = Record<ExportQuality, number>

export interface ExportRequest {
  projectId: string
  /** Nombre sin extensión, tal como lo escribe el usuario. */
  fileName: string
  /** Carpeta absoluta donde se guarda. */
  folder: string
  format: ExportFormat
  quality: ExportQuality
}

export type ExportResult =
  | {
      status: 'done'
      /** Ruta final (puede llevar " (2)" si ya existía el nombre). */ path: string
      bytes: number
    }
  | { status: 'canceled' }

/** Avance de la exportación en curso, de 0 a 1. */
export interface ExportProgress {
  projectId: string
  fraction: number
}

/** Carpeta de destino con un texto corto para mostrar ("Documentos > SoundsGood"). */
export interface ExportFolder {
  path: string
  label: string
}

/**
 * "2.0 MB", "850 KB": como en el mockup, con un decimal en MB. Usa unidades de
 * 1000 (128 kbps durante 2:05 ≈ 2.0 MB, igual que el mockup).
 */
export function formatSize(bytes: number): string {
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1000))} KB`
  return `${(bytes / 1_000_000).toFixed(1)} MB`
}
