# Herramientas de clip · etapa 7

## Comportamiento

Las herramientas están en la barra de íconos del mockup "Proyecto en curso"
(Cortar, Volumen, Desvanecer, Efectos y Velocidad). Cortar actúa en el cursor;
las otras cuatro se activan al seleccionar un clip y abren su panel flotando
debajo de su botón, una a la vez. El panel se cierra con el mismo botón, con su
X o con Escape (el foco regresa al botón). Agregar pista, Borrar clip y el zoom
quedan debajo de la línea de tiempo, donde el mockup pone el zoom. Cada
herramienta tiene Aplicar y Restablecer; cada confirmación crea una entrada en
el historial. No se modifica la fuente original.

- Volumen: de −60 a +24 dB, inicial 0 dB; entrada numérica y deslizador.
- Desvanecer: entrada/salida en segundos y curva Lineal/Suave. Las duraciones
  se limitan al clip. Un fade de N samples incluye ambos extremos; uno de un
  sample silencia ese extremo. Los fades solapados se multiplican.
- Velocidad: 0.5×–2× con SoundTouch, conservando tono e inicio del clip. Cambia
  su duración, sin mover los otros clips. Los fades escalan con la velocidad.
- Efectos: eco y reverberación, cada uno de 0 a 100 %. Eco de 300 ms con feedback
  fijo de 0.4; reverberación JUCE con sala 0.65 y damping 0.5. Se conserva el
  sonido seco y se suma el efecto. Las colas terminan al final del clip.

La cadena es velocidad → eco → reverberación → volumen/fades. No se recortan
amplitudes superiores a 1 en esta etapa. Los picos de la miniatura muestran la
mezcla procesada; la forma de onda de cada clip sigue mostrando su fuente,
comprimida o expandida según la velocidad.

## Modelo, cortes y persistencia

El formato de project.json es 2. Se leen proyectos versión 1 con parámetros
neutros. Guardar escribe versión 2; las versiones antiguas de la app no lo leen.

Los rangos sourceStart/sourceEnd se expresan en samples de la fuente procesada
a la velocidad del clip. speedStart/speedEnd conservan los límites originales
para evitar redondeos acumulados al cambiar velocidad. El inicio en la línea de
tiempo no cambia. Cortar conserva las envolventes y el contexto de los efectos,
por lo que no reinicia el eco/reverb ni altera las muestras en el punto de corte.
Al cambiar velocidad o volver a aplicar efectos a una parte cortada, se crea un
contexto nuevo para esa parte. Cambiar velocidad reinicia también el contexto de
fades y escala sus duraciones, limitándolas al nuevo largo.

## Procesamiento

La app usa executeAsync/undoAsync/redoAsync. El hilo principal toma una copia
del modelo e historial; un trabajador compila el grafo con buffers propios.
Solo publica si coinciden la revisión y la identidad de la apertura del proyecto.
Un cierre, reapertura o edición concurrente invalida el resultado pendiente.
El panel muestra Procesando clip… y evita superponer ediciones mientras espera.
Abrir proyectos procesa también en un trabajador. Reproducir, cambiar de pestaña
y calcular miniaturas usan el grafo ya preparado. Importar añade el nuevo clip
al grafo sin recalcular los efectos existentes.

El callback no ejecuta SoundTouch ni reverberación: solo mezcla buffers y aplica
la envolvente, sin reservar memoria. Una caché inmutable comparte los resultados
DSP entre grafos y partes cortadas. Ganancia, fades y movimiento reutilizan las
muestras procesadas; cambiar parámetros DSP invalida solo el resultado afectado.
Guardar, cerrar e importar esperan las ediciones pendientes del mismo proyecto.
Cambiar de pestaña no permite que un resultado anterior reemplace el proyecto visible.
Los archivos largos consumen memoria adicional, sin bloquear el hilo de interfaz. No hay cancelación ni porcentaje de progreso en esta etapa.

SoundTouch se fija mediante submódulo y se distribuye como SoundTouchDLL.dll,
acompañada de su licencia en resources/engine. Para un checkout nuevo:

git submodule update --init --recursive

## Validación local

- Catch2: ganancia/fades; tono/duración de SoundTouch; velocidad y posición;
  límites sin redondeo acumulado; impulso de eco y cola de reverb; corte exacto,
  deshacer/rehacer y roundtrip del formato.
- Addon en Node y Electron: herramientas, historial, guardado/reapertura y rechazo
  de un resultado asíncrono si el proyecto cambia durante el procesamiento.
- Editor: TypeScript, ESLint y Vitest.
- Playwright con motor real: las cuatro herramientas, undo/redo y guardar/reabrir;
  regresiones de importación, grabación, arrastre, reproducción y pestañas.

La prueba MP3 preexistente se omite porque falta su fixture.

## Rendimiento y revisión de escucha (2026-11-29)

Benchmark reproducible: node audio-engine/scripts/benchmark-tools.cjs.
Windows x64, Ryzen 7 7730U, 15 GiB de RAM disponibles al sistema, Node 26.8.1,
MSVC Release. WAV estéreo a 48 kHz, velocidad 0.5×, eco 50 % y reverb 40 %.
Medidas de una corrida; no son garantías para otro equipo.

| Escenario | Velocidad | Efectos | Volumen/undo/redo | Reabrir | Pico RSS | Retraso máximo del temporizador JS |
|---|---|---|---|---|---|---|
| 3 pistas de 2 minutos | 559–586 ms por pista | 477–485 ms | <1 ms | 3.196 ms | 707 MiB | 29 ms |
| 1 pista de 10 minutos | 2.829 ms | 2.330 ms | <1 ms | 5.503 ms | 1.147 MiB | 41 ms |

Antes de reutilizar DSP, cambiar volumen en el audio de 10 minutos tardaba
5.886 ms y el pico RSS alcanzaba 1.585 MiB. El tiempo medido incluye la API nativa;
no mide latencia física de la tarjeta de sonido.

Las pruebas de calidad comprueban frecuencia por canal, ausencia de DC apreciable,
señal finita, amplitud y duración; también renderizan una frase musical con las
herramientas individuales y combinadas. Para generar seis WAV comparativos,
compilar las pruebas y ejecutar desde PowerShell en la raíz:

~~~powershell
$env:SOUNDSGOOD_AUDITION_DIR = Join-Path (Get-Location) 'audio-engine/build/audicion'
& ./audio-engine/build/Release/soundsgood-tests.exe '[quality]'
Remove-Item Env:SOUNDSGOOD_AUDITION_DIR
~~~

A-original, B-eco, C-reverberacion, D-velocidad-0.5, E-velocidad-2 y F-todas quedan
en esa carpeta. Son muestras sintéticas reproducibles para comparar tono,
repeticiones, cola y fades. La valoración subjetiva con auriculares queda para el
revisor humano del PR; las métricas automáticas no equivalen a una escucha.

La aplicación también se empaqueta con electron-builder. La suite Playwright
puede probar el ejecutable empaquetado definiendo SOUNDSGOOD_E2E_EXECUTABLE con
su ruta absoluta (editor/dist/win-unpacked/soundsgood-frontend.exe).

