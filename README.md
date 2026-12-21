# PLADEN - Planificador diario de energía solar

Aplicación PWA para planificar el uso de energía solar con pronósticos actualizados cada 15 minutos.

## Características

- Pronóstico de irradiancia solar actual y 2 días siguientes
- Simulación de carga de baterías
- Métricas de energía solar recibida y estimada
- Gráficos interactivos de % de carga vs tiempo
- Funcionamiento total offline
- Alertas de conexión y datos desactualizados

## Tecnologías

- PWA (Progressive Web App)
- IndexedDB para almacenamiento offline
- Service Worker para actualizaciones
- Chart.js para visualización

## Instalación

1. Clonar el repositorio
2. Abrir index.html en navegador
3. Instalar como aplicación desde navegador

## Depuración local

En desarrollo, los logs de la app se escriben en `logs/pladen-debug.log` dentro del proyecto. Esto solo ocurre en `localhost`; en el despliegue real el log a archivo se desactiva automáticamente.

1. Iniciar el servidor local:
   ```bash
   node scripts/dev-server.js
   ```
2. Abrir `http://localhost:8080` en el navegador.
3. Revisar `logs/pladen-debug.log` o `http://localhost:8080/__debug-log`.

La carpeta y el archivo de log están ignorados por Git.

## Desarrollado para

- Inicialmente para usuarios con sistemas solares en Cuba, pero no limitado a ello
- Planificación diaria de energía, para tener una idea clara de como será su generación lo más cercana posible
- Condiciones de internet limitado o inestable
