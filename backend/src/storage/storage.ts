// Archivos (audios subidos y vistas previas de la biblioteca) en un bucket S3.
// En local es MinIO (docker-compose.yml); cualquier servicio compatible con S3 sirve.

import type { Readable } from 'node:stream'

import * as Minio from 'minio'

import type { StorageConfig } from '../config.ts'

export interface StoredObject {
  stream: Readable
  size: number
  contentType: string
}

export interface ObjectStorage {
  /** Crea el bucket si no existe. Reintenta mientras el servicio arranca. */
  ensureBucket(): Promise<void>
  put(key: string, data: Buffer, contentType: string): Promise<void>
  /** null si no existe. */
  get(key: string): Promise<StoredObject | null>
  remove(key: string): Promise<void>
}

const isNotFound = (error: unknown): boolean =>
  ['NoSuchKey', 'NotFound'].includes((error as { code?: string }).code ?? '')

export function createS3Storage(config: StorageConfig): ObjectStorage {
  const client = new Minio.Client({
    endPoint: config.endPoint,
    port: config.port,
    useSSL: config.useSSL,
    accessKey: config.accessKey,
    secretKey: config.secretKey
  })
  const bucket = config.bucket

  return {
    async ensureBucket() {
      for (let attempt = 1; ; attempt++) {
        try {
          if (!(await client.bucketExists(bucket))) await client.makeBucket(bucket)
          return
        } catch (error) {
          if (attempt >= 30) throw error
          await new Promise((resolve) => setTimeout(resolve, 1000))
        }
      }
    },

    async put(key, data, contentType) {
      await client.putObject(bucket, key, data, data.length, { 'Content-Type': contentType })
    },

    async get(key) {
      try {
        const stat = await client.statObject(bucket, key)
        const stream = await client.getObject(bucket, key)
        return {
          stream,
          size: stat.size,
          contentType: stat.metaData['content-type'] ?? 'application/octet-stream'
        }
      } catch (error) {
        if (isNotFound(error)) return null
        throw error
      }
    },

    async remove(key) {
      await client.removeObject(bucket, key)
    }
  }
}
