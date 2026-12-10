# Contenido de la pantalla de espera — runbook de despliegue (v2.9.0)

Módulo que muestra videos e imágenes educativas en la pantalla de turnos **nueva** (`/turns/queue-v2`) durante los
tiempos muertos, y página de administración en `/admin/screen-content` (administrador y supervisor).

Regla del módulo: el contenido solo corre cuando no hay llamado. Un llamado lo corta antes de la primera campana.

## Qué cambia en el servidor

| Cambio | Detalle |
|---|---|
| Tabla nueva | `ScreenContentItem` (migración `20261210000000_add_screen_content`, idempotente) |
| Ajustes | Fila `screenContentConfig` en `SystemState` (se crea sola al guardar ajustes) |
| Carpeta de medios | Fuera del repo. Por defecto `../toma-turno-media/screen` respecto al directorio de la app |
| Variable opcional | `SCREEN_MEDIA_DIR` (ruta absoluta) para mover la carpeta de medios |
| Pantalla | `/turns/queue-v2` es la pantalla nueva. `/turns/queue` no cambia y es el rollback |

La carpeta de medios vive fuera del repo a propósito: `auto_deploy.sh` y `deploy_production.sh` mueven el directorio
de la app y vuelven a clonar, así que cualquier archivo subido dentro del repo se perdería.

## Antes de desplegar

1. Hacerlo fuera del horario de atención (7:00 a 19:00).
2. Respaldar la base de datos.
3. Confirmar que PM2 corre **un solo proceso** de `toma-turno` (modo fork). El candado de "una subida a la vez" vive
   en el proceso; con varios procesos habría que coordinarlo de otra forma.
4. Confirmar espacio en disco para los medios (cada video pesa hasta 150 MB).

## Despliegue

```bash
# En /home/dynamtek/toma-turno-moderno
git fetch origin && git checkout <rama o tag de la versión>
npm ci
npx prisma migrate deploy        # aplica solo la migración nueva; no toca tablas existentes
npx prisma generate
npm run build:prod
mkdir -p ../toma-turno-media/screen   # debe ser escribible por el usuario que corre PM2
pm2 restart toma-turno
```

Nota sobre la migración: el historial de migraciones del repo ya venía desfasado respecto al esquema (enum
`UserStatus`, columnas de `TurnRequest`, etc.). La migración nueva solo crea `ScreenContentItem` y sus índices con
`IF NOT EXISTS`. Si `migrate deploy` se queja del historial, aplicar el archivo SQL directamente con `psql` es
equivalente y seguro de repetir.

## Verificación después de desplegar

1. `curl -s http://localhost:3000/api/screen-content/playlist` → `{"success":true,"data":{"config":…,"items":[]}}`.
2. Entrar como administrador → tablero → "Pantalla de espera". Subir un video MP4 corto, encenderlo.
3. Abrir `/turns/queue-v2` en una TV: el video aparece en menos de un minuto.
4. Llamar a un paciente de prueba: el video se corta, suenan las campanas y la voz, y tras la espera el video
   vuelve a empezar desde el inicio.
5. La pantalla anterior `/turns/queue` sigue funcionando igual.

## Rollback (de menor a mayor)

1. **Apagar el módulo sin desplegar nada:** página de administración → "Mostrar contenido en la pantalla" apagado.
   Las TV vuelven a los consejos habituales en un minuto.
2. **Volver a la pantalla anterior:** apuntar las TV a `/turns/queue`.
3. **Volver de versión:** `git checkout` a la versión previa, `npm ci`, `npm run build:prod`, `pm2 restart toma-turno`.
   La tabla nueva puede quedarse: la versión anterior no la usa.

## Límites y formatos

- Video: MP4 (H.264, audio AAC opcional), hasta 150 MB y 10 minutos.
- Imagen: JPG, PNG o WebP, hasta 10 MB.
- Los archivos nuevos entran apagados. Un archivo borrado o reemplazado se mueve a `trash/` dentro de la carpeta
  de medios (no se borra del disco); vaciarla a mano cuando haga falta.

## Pendientes conocidos antes de lanzar en el INER

- Probar en una TV real del INER (decodificación de video y audio con sonido).
- Decidir si la voz del llamado usa ElevenLabs (envía el nombre del paciente a un tercero) o la voz del navegador.
- Confirmar que el servidor tiene salida a internet si se usa ElevenLabs; sin ella cada llamado espera hasta 4 s
  antes de usar la voz del navegador.
- `/api/tts/announce` no pide autenticación (existía antes de este módulo).
- Las rutas de subida no pasan por el límite de peticiones del middleware; las protege la autenticación.
