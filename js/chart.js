// Biblioteca Chart.js para gráficos
// Versión: 4.4.0
// URL: https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.js

// Este archivo es un placeholder para la biblioteca Chart.js
// En la implementación real, se incluiría desde CDN o se construiría el bundle

if (typeof Chart === 'undefined') {
  // Si Chart.js no está disponible, crear un objeto básico
  window.Chart = {
    defaults: {
      global: {
        responsive: true,
        maintainAspectRatio: false
      }
    }
  };
}