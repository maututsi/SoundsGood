Sin atribución IA en los commits.

## Ramas

- `development` es la rama donde se desarrolla y la rama por defecto del repo.
- El trabajo nuevo va en una rama que sale de `development` (por ejemplo `feat/etapa-4`) y se integra de vuelta en `development`.
- No se trabaja directamente sobre `main`.

## Pull requests

- Todo cambio entra a `development` (y a `main`) **solo por pull request**. No se hace push ni merge directo a esas ramas, aunque GitHub lo permita (el repo no tiene protección de ramas). Así cada cambio queda registrado y, si hace falta, se puede revisar.
- El autor puede integrar su propio PR cuando CI (`Pruebas`) esté en verde. No hace falta aprobación de otra persona.
- CI corre en el PR, no en cada push a una rama sin PR. Un PR que solo cambia documentación (`.md`, `docs/`, `mockups/`) no corre CI y se puede integrar directo.
- Si el cambio necesita revisión (por ejemplo, toca el motor, el formato de `project.json` o algo que use otra persona), el autor la pide en el PR y espera a que lo revisen antes de integrarlo.
- Un PR por etapa o por cambio, no varias etapas juntas. Si una etapa depende de otra que aún no entra, se espera a que entre o se abre el PR contra la rama de la anterior.
- La descripción del PR dice qué cambia y cómo se probó.

## Levantar la app en local

Los pasos completos están en el [README](README.md#levantar-la-app-en-local). En corto, desde `editor/`:

```
npm run build:engine
npm run dev
```

Para Sonidos, Elegir sonidos y Mi cuenta hace falta el backend: `docker compose up -d --build` desde `backend/` (la clave de Freesound va en `backend/.env`, ver el README).
