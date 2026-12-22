# Notificaciones locales para OpenCode

Envía notificaciones de escritorio cuando termina una respuesta principal o se necesita atender un permiso o una pregunta.

## Características

- Notificaciones nativas de Windows con sonido opcional.
- Filtros por motivo y pausa de avisos automáticos.
- Prueba de entrega desde la interfaz de OpenCode.
- Supresión de duplicados y atribución de atención de subagentes al proyecto principal.
- Contenido reducido al proyecto y un motivo fijo, sin texto de conversaciones ni comandos.

## Requisitos

- OpenCode **2.6.4**.
- Node.js 24 o posterior para las pruebas de lógica; Node.js 26.4 o posterior para el runtime Node de OpenTUI.
- Bun 1.3.14 o posterior para el runtime de terminal y sus pruebas.

## Instalación

Desde la raíz del repositorio:

```sh
npm ci
```

Añade la ruta absoluta del repositorio a la lista `plugins` de `cli.json` en el directorio de configuración de OpenCode, sin sustituir las entradas existentes:

```json
{
  "plugins": [
    {
      "package": "C:/plugins/avisos"
    }
  ]
}
```

Sustituye la ruta del ejemplo por la ubicación real y reinicia OpenCode. La extensión puede activarse o desactivarse desde `/plugins`.

## Uso

| Control | Acción |
| --- | --- |
| `/avisos` | Configurar avisos, sonido y motivos. |
| Probar notificación | Solicitar una notificación con la configuración actual. |

## Funcionamiento

Los cambios se guardan al seleccionar una opción. Las interrupciones y los fallos no se notifican como respuestas terminadas. Para evitar duplicados, desactiva el avisador nativo añadiendo `"-opencode.notifications"` a la lista `plugins` de `cli.json`.

El adaptador de Windows utiliza PowerShell 5.1 y WinRT. Registra el remitente «OpenCode - Avisos» para el usuario actual, sin permisos de administrador. La entrada de registro permanece después de desactivar el plugin.

## Compatibilidad y límites

Windows controla la presentación y el sonido mediante sus permisos, No molestar y volumen. «Prueba enviada» confirma la aceptación de la solicitud, no que el banner se haya visto o el sonido se haya oído. Fuera de Windows delega en la API de atención del host; esa compatibilidad no está validada.

## Desarrollo

```sh
npm test
npm run typecheck
```

Las pruebas de lógica no sustituyen la comprobación interactiva en OpenCode. Cualquier cambio en adaptadores internos requiere verificar la versión del host y el ciclo de activación y descarga.
