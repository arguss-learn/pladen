const CACHE_NAME = 'pladen-v38';
const API_CACHE_NAME = 'pladen-api-v2';
const API_NETWORK_TIMEOUT_MS = 5000;
const STATIC_CACHE_URLS = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './css/compat.css',
  './css/consumo.css',
  './js/logger.js',
  './js/logger-ui.js',
  './js/app.js',
  './js/db.js',
  './js/panels.js',
  './js/weather.js',
  './js/solar.js',
  './js/chart.js',
  './js/utils.js',
  './js/compat-calc.js',
  './js/compat.js',
  './js/consumo-calc.js',
  './js/consumo.js',
  './tools/compatibilidad.html',
  './tools/consumo.html',
  './assets/icons/icon-192x192.png',
  './assets/background/solar-panels.jpg',
  './docs/manual.html',
  './docs/manual-compatibilidad.html',
  './docs/img/manual/compatibilidad-herramienta.png',
  './docs/img/manual/dashboard.png',
  './docs/img/manual/config-panel.png',
  './docs/img/manual/chart-tooltip.png',
  './docs/img/manual/chart-pv.png',
  './docs/img/manual/chart-irradiance.png',
  './docs/img/manual/battery-control.png',
  './docs/img/manual/forecast-tomorrow.png',
  './docs/img/manual/location-modal.png'
];

// Instalación del Service Worker
self.addEventListener('install', event => {
  console.log('Service Worker instalando...');
  
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => {
        console.log('Cache abierto');
        return cache.addAll(STATIC_CACHE_URLS);
      })
      .then(() => self.skipWaiting())
  );
});

// Activación del Service Worker
self.addEventListener('activate', event => {
  console.log('Service Worker activado');
  
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheName !== CACHE_NAME && cacheName !== API_CACHE_NAME) {
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Petición de API con límite de tiempo para no dejar la UI esperando
function fetchApiWithTimeout(request) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_NETWORK_TIMEOUT_MS);
  return fetch(request, { signal: controller.signal, cache: 'no-store' })
    .finally(() => clearTimeout(timer));
}

// Interceptar peticiones de red
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  
  // No interceptar el endpoint local de logs de depuración ni peticiones no-GET
  if (event.request.method !== 'GET' || url.pathname === '/__debug-log') {
    return;
  }
  
  // Si es una petición a API meteorológica: red primero, caché como respaldo
  if (url.hostname === 'api.open-meteo.com' || url.hostname === 'api.weatherapi.com') {
    event.respondWith(
      (async () => {
        try {
          const networkResponse = await fetchApiWithTimeout(event.request);
          if (networkResponse && networkResponse.ok) {
            try {
              const cache = await caches.open(API_CACHE_NAME);
              await cache.put(event.request, networkResponse.clone());
            } catch (cacheError) {
              // Si falla el caché, la respuesta de red sigue siendo válida
            }
            return networkResponse;
          }
          const cached = await caches.match(event.request);
          return cached || networkResponse;
        } catch (error) {
          const cached = await caches.match(event.request);
          if (cached) {
            return cached;
          }
          throw error;
        }
      })()
    );
  } 
  // Para peticiones estáticas
  else {
    event.respondWith(
      caches.match(event.request)
        .then(response => {
          return response || fetch(event.request);
        })
    );
  }
});

// Manejo de mensajes del cliente
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Sincronización en segundo plano
self.addEventListener('sync', event => {
  if (event.tag === 'weather-sync') {
    event.waitUntil(syncWeatherData());
  }
});

// Función de sincronización
async function syncWeatherData() {
  try {
    // Aquí iría la lógica de sincronización
    console.log('Sincronizando datos meteorológicos...');
  } catch (error) {
    console.error('Error en sincronización:', error);
  }
}