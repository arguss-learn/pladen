# PLADEN - Planificador diario de energía solar

Aplicación PWA para planificar el uso de energía solar con pronósticos actualizados cada 15 minutos.

[![Abrir aplicación](https://img.shields.io/badge/Abrir%20app-arguss--learn.github.io%2Fpladen-1a73e8)](https://arguss-learn.github.io/pladen/)
[![Open app](https://img.shields.io/badge/Open%20app-arguss--learn.github.io%2Fpladen-34a853)](https://arguss-learn.github.io/pladen/)

🌐 **Español** | [English](#english)

## Acceso a la aplicación

La aplicación está publicada en GitHub Pages:

**https://arguss-learn.github.io/pladen/**

📖 **Manual de usuario (ES/EN):** [docs/manual.html](docs/manual.html) · [versión publicada](https://arguss-learn.github.io/pladen/docs/manual.html)

🔋 **Herramienta de presupuesto de consumo diario:** [tools/consumo.html](tools/consumo.html) · [versión publicada](https://arguss-learn.github.io/pladen/tools/consumo.html)

🔌 **Herramienta de compatibilidad panel–cargador solar:** [tools/compatibilidad.html](tools/compatibilidad.html) · [versión publicada](https://arguss-learn.github.io/pladen/tools/compatibilidad.html)

📘 **Manual de la herramienta de compatibilidad (ES/EN):** [docs/manual-compatibilidad.html](docs/manual-compatibilidad.html) · [versión publicada](https://arguss-learn.github.io/pladen/docs/manual-compatibilidad.html)

Cómo usarla:

1. Abre el enlace en un navegador moderno (Chrome, Edge, Firefox o Safari).
2. Opcional: instálala como aplicación (PWA) desde el menú del navegador ("Instalar aplicación" o "Agregar a la pantalla de inicio").
3. Después de la primera carga funciona sin conexión; los datos meteorológicos se actualizan cuando hay internet.
4. No requiere registro ni API key: usa Open-Meteo.

Si haces cambios en el repositorio, el workflow de GitHub Actions (`.github/workflows/`) publica automáticamente la nueva versión en esa URL. Si no ves los cambios, recarga forzada o desregistra el Service Worker.

## Características

- Pronóstico de irradiancia solar actual y 2 días siguientes
- Simulación de carga de baterías (porcentaje de carga final y excedente estimados)
- Configuración de paneles: potencia (W), cantidad, inclinación, orientación con brújula y factor de rendimiento
- Manual de usuario bilingüe (ES/EN) con ejemplos y capturas
- Menú lateral con Acerca de PLADEN y acceso a herramientas
- Presupuesto de consumo diario con batería y paneles recomendados (kWh/día, Ah, W FV, pico de arranque)
- Herramienta de compatibilidad panel–cargador solar (Voc en frío, ventana MPPT, corriente y potencia, semáforo)
- Manual independiente de la herramienta de compatibilidad (ES/EN)
- Gráficos interactivos: producción fotovoltaica (kWh) e irradiancia solar horizontal (W/m²)
- Métricas de energía solar recibida y estimada según la configuración FV
- Guardado automático de la configuración (IndexedDB + localStorage)
- Batería personalizada por capacidad (kWh)
- Funcionamiento total offline
- Alertas de conexión y datos desactualizados

## Tecnologías

- PWA (Progressive Web App)
- IndexedDB para almacenamiento offline
- Service Worker para actualizaciones
- Chart.js para visualización
- Open-Meteo para datos meteorológicos e irradiancia inclinada

## Instalación local

1. Clonar el repositorio
2. Abrir `index.html` en el navegador, o usar el servidor local (recomendado)
3. Instalar como aplicación desde el navegador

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

---

## English

Daily solar energy planner PWA with forecasts updated every 15 minutes.

### Accessing the application

The application is published on GitHub Pages:

**https://arguss-learn.github.io/pladen/**

📖 **User manual (ES/EN):** [docs/manual.html](docs/manual.html) · [published version](https://arguss-learn.github.io/pladen/docs/manual.html)

🔋 **Daily energy consumption budget tool:** [tools/consumo.html](tools/consumo.html) · [published version](https://arguss-learn.github.io/pladen/tools/consumo.html)

🔌 **Panel–portable station compatibility tool:** [tools/compatibilidad.html](tools/compatibilidad.html) · [published version](https://arguss-learn.github.io/pladen/tools/compatibilidad.html)

📘 **Compatibility tool manual (ES/EN):** [docs/manual-compatibilidad.html](docs/manual-compatibilidad.html) · [published version](https://arguss-learn.github.io/pladen/docs/manual-compatibilidad.html)

How to use it:

1. Open the link in a modern browser (Chrome, Edge, Firefox or Safari).
2. Optional: install it as an app (PWA) from the browser menu ("Install app" or "Add to Home Screen").
3. After the first load it works offline; weather data refreshes when internet is available.
4. No sign-up or API key required: it uses Open-Meteo.

Changes pushed to the repository are automatically deployed to that URL by the GitHub Actions workflow (`.github/workflows/`). If changes do not appear, force reload or unregister the Service Worker.

### Features

- Current solar irradiance forecast and the next 2 days
- Battery charging simulation (estimated final charge percentage and surplus energy)
- Panel configuration: power (W), quantity, tilt, orientation with compass and performance factor
- Bilingual user manual (ES/EN) with examples and screenshots
- Side menu with About PLADEN and tool access
- Daily energy consumption budget with recommended battery and PV array (kWh/day, Ah, PV W, startup peak)
- Panel–portable station compatibility tool (cold Voc, MPPT window, current and power, traffic light)
- Standalone compatibility tool manual (ES/EN)
- Interactive charts: PV production (kWh) and horizontal solar irradiance (W/m²)
- Received and estimated solar energy metrics based on the PV configuration
- Automatic configuration saving (IndexedDB + localStorage)
- Custom battery capacity (kWh)
- Fully offline operation
- Connection and stale data alerts

### Technologies

- PWA (Progressive Web App)
- IndexedDB for offline storage
- Service Worker for updates
- Chart.js for visualization
- Open-Meteo for weather and tilted irradiance data

### Local installation

1. Clone the repository
2. Open `index.html` in the browser, or use the local server (recommended)
3. Install as an app from the browser

### Local debugging

In development, app logs are written to `logs/pladen-debug.log` inside the project. This only happens on `localhost`; file logging is automatically disabled in the deployed site.

1. Start the local server:
   ```bash
   node scripts/dev-server.js
   ```
2. Open `http://localhost:8080` in the browser.
3. Check `logs/pladen-debug.log` or `http://localhost:8080/__debug-log`.

The log folder and file are ignored by Git.

### Built for

- Initially for users with solar systems in Cuba, but not limited to it
- Daily energy planning, to get a clear idea of how generation will be as accurately as possible
- Limited or unstable internet conditions
