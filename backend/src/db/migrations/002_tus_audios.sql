-- "Tus audios": los audios que sube cada usuario. El archivo vive en el
-- almacenamiento S3 (MinIO) bajo `object_key`; aquí solo los datos.

CREATE TABLE user_sounds (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title            text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  file_name        text NOT NULL,
  object_key       text NOT NULL UNIQUE,
  content_type     text NOT NULL,
  size_bytes       bigint NOT NULL CHECK (size_bytes > 0),
  duration_seconds double precision NOT NULL CHECK (duration_seconds > 0),
  published_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX user_sounds_user_id ON user_sounds (user_id, created_at DESC);
