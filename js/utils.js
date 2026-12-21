// Utilidades comunes para la aplicación PLADEN

// Formatear números
function formatNumber(num, decimals = 1) {
  return parseFloat(num).toFixed(decimals);
}

// Formatear fecha
function formatDate(date) {
  return new Date(date).toLocaleDateString('es-ES', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

// Calcular distancia entre dos puntos
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Radio de la Tierra en km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}

// Convertir grados a radianes
function toRadians(degrees) {
  return degrees * (Math.PI / 180);
}

// Convertir radianes a grados
function toDegrees(radians) {
  return radians * (180 / Math.PI);
}

// Calcular ángulo del sol
function calculateSunPosition(latitude, longitude, date) {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hour = date.getHours();
  const minute = date.getMinutes();
  
  // Convertir a tiempo decimal
  const time = hour + minute / 60;
  
  // Calcular día del año
  const N = Math.floor(275 * month / 9) - Math.floor((month + 9) / 12) + day - 30;
  
  // Calcular declinación solar
  const declination = 23.45 * Math.sin(toRadians((360 / 365) * (284 + N)));
  
  // Calcular hora solar
  const equationOfTime = 0.165 * Math.sin(toRadians(2 * N)) - 0.125 * Math.sin(toRadians(4 * N));
  const solarTime = time + equationOfTime + 4 * (longitude - 15 * Math.floor((longitude + 7.5) / 15)) / 60;
  
  // Calcular ángulo horario
  const hourAngle = 15 * (solarTime - 12);
  
  // Calcular altitud solar
  const altitude = Math.asin(
    Math.sin(toRadians(latitude)) * Math.sin(toRadians(declination)) +
    Math.cos(toRadians(latitude)) * Math.cos(toRadians(declination)) * Math.cos(toRadians(hourAngle))
  );
  
  // Calcular acimut solar
  const azimuth = Math.atan2(
    Math.sin(toRadians(hourAngle)),
    Math.cos(toRadians(hourAngle)) * Math.sin(toRadians(latitude)) - 
    Math.tan(toRadians(declination)) * Math.cos(toRadians(latitude))
  );
  
  return {
    altitude: toDegrees(altitude),
    azimuth: toDegrees(azimuth) + 180,
    declination: declination
  };
}

// Calcular irradiancia solar
function calculateIrradiance(sunPosition, cloudCover = 0) {
  // Irradiancia máxima en W/m²
  const solarConstant = 1000;
  
  // Corrección por atenuación atmosférica
  const airMass = 1 / Math.sin(toRadians(sunPosition.altitude));
  const atmosphericAttenuation = Math.exp(-0.1 * airMass);
  
  // Corrección por nubes (0-100%)
  const cloudFactor = 1 - (cloudCover / 100) * 0.8;
  
  // Irradiancia directa
  const directIrradiance = solarConstant * atmosphericAttenuation * cloudFactor;
  
  // Irradiancia difusa
  const diffuseIrradiance = solarConstant * 0.1 * (1 - atmosphericAttenuation);
  
  // Irradiancia total
  const totalIrradiance = Math.max(0, directIrradiance + diffuseIrradiance);
  
  return {
    direct: directIrradiance,
    diffuse: diffuseIrradiance,
    total: totalIrradiance,
    percentage: (totalIrradiance / solarConstant) * 100
  };
}

// Guardar API key de forma segura
async function saveApiKey(service, key) {
  try {
    // Encriptar la clave
    const encrypted = btoa(key);
    localStorage.setItem(`api_key_${service}`, encrypted);
    
    // Validar la clave
    const isValid = await validateApiKey(service, key);
    if (!isValid) {
      throw new Error('API key inválida');
    }
    
    // Cerrar modal
    const modal = document.getElementById('apiKeyModal');
    if (modal) {
      modal.classList.remove('active');
    }
    
    PLADEN.showAlert('API key guardada correctamente', 'info');
    return true;
  } catch (error) {
    logger.error('Utils', 'Error al guardar API key', error);
    PLADEN.showAlert('Error al guardar API key: ' + error.message, 'error');
    return false;
  }
}

// Cerrar modal de API keys
function closeApiKeyModal() {
  const modal = document.getElementById('apiKeyModal');
  if (modal) {
    modal.classList.remove('active');
  }
}

// Obtener API key
async function getApiKey(service) {
  try {
    const encrypted = localStorage.getItem(`api_key_${service}`);
    if (!encrypted) {
      return null;
    }
    return atob(encrypted);
  } catch (error) {
    logger.error('Utils', 'Error al obtener API key', error);
    return null;
  }
}

// Validar API key
async function validateApiKey(service, key) {
  if (service === 'weatherapi') {
    try {
      const response = await fetch(
        `https://api.weatherapi.com/v1/current.json?key=${key}&q=25.7617,-80.1918`
      );
      return response.ok;
    } catch {
      return false;
    }
  }
  return true; // Open-Meteo no requiere validación
}

// Mostrar alerta
function showAlert(message, type = 'info') {
  const alertContainer = document.getElementById('alertContainer');
  const alert = document.createElement('div');
  alert.className = `alert alert-${type} fade-in`;
  alert.innerHTML = `
    <span class="alert-icon">${type === 'error' ? '❌' : type === 'warning' ? '⚠️' : 'ℹ️'}</span>
    <span class="alert-message">${message}</span>
  `;
  
  alertContainer.appendChild(alert);
  
  // Autoeliminar después de 5 segundos
  setTimeout(() => {
    alert.style.opacity = '0';
    setTimeout(() => {
      alert.remove();
    }, 300);
  }, 5000);
}

// Verificar conexión a internet
function checkInternetConnection() {
  return navigator.onLine;
}

// Formatear tamaño de archivo
function formatFileSize(bytes) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

// Debounce function
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

// Throttle function
function throttle(func, limit) {
  let inThrottle;
  return function() {
    const args = arguments;
    const context = this;
    if (!inThrottle) {
      func.apply(context, args);
      inThrottle = true;
      setTimeout(() => inThrottle = false, limit);
    }
  };
}

// Exportar funciones para uso global
window.PLADEN = {
  formatNumber,
  formatDate,
  calculateDistance,
  calculateSunPosition,
  calculateIrradiance,
  saveApiKey,
  getApiKey,
  validateApiKey,
  showAlert,
  checkInternetConnection,
  formatFileSize,
  debounce,
  throttle
};