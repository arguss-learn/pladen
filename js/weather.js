// Gestión de servicios meteorológicos para PLADEN

class WeatherService {
  constructor() {
    this.services = [
      {
        name: 'open-meteo',
        priority: 1,
        baseUrl: 'https://api.open-meteo.com/v1/forecast',
        requiresApiKey: false,
        enabled: true
      },
      {
        name: 'weatherapi',
        priority: 2,
        baseUrl: 'https://api.weatherapi.com/v1/forecast.json',
        requiresApiKey: true,
        enabled: true
      }
    ];
    
    this.currentLocation = null;
    this.lastUpdate = null;
    this.updateInterval = 15 * 60 * 1000; // 15 minutos
    this.isRunning = false;
    this.firstUpdate = true; // Indicador de primera actualización
    this.lastAttemptedServices = [];
    this.sourceMeta = new WeakMap(); // Metadatos de depuración por respuesta procesada

    // Caché con expiración dinámica según calidad de datos
    this.cache = null;
    this.cacheTimestamp = 0;
    this.cacheQuality = 0;
    this.minCacheTTL = 5 * 60 * 1000;   // 5 minutos
    this.maxCacheTTL = 15 * 60 * 1000;  // 15 minutos

    // Reintentos con backoff exponencial
    this.retry = {
      attempts: 3,
      baseDelay: 500,
      maxDelay: 4000
    };

    // Rangos válidos para validación de datos
    this.validRanges = {
      irradiance: { min: 0, max: 1500 }, // W/m²
      temperature: { min: -50, max: 60 }, // °C
      cloudCover: { min: 0, max: 100 } // %
    };
    
    // Inicializar
    // (la inicialización se realiza desde PLADENApp después de dbManager.init)
    // La inicialización se realiza desde PLADENApp después de dbManager.init
    const appOpened = localStorage.getItem('pladenAppOpened');
    if (!appOpened) {
      this.firstUpdate = true;
    } else {
      this.firstUpdate = false;
    }
  }

  async init() {
    try {
      // Obtener ubicación guardada
      this.currentLocation = await dbManager.getLocation();
      
      // Respaldo en localStorage si la DB no la devuelve
      if (!this.currentLocation) {
        try {
          const savedLocation = JSON.parse(localStorage.getItem('pladen_location') || 'null');
          if (savedLocation && Number.isFinite(Number(savedLocation.lat)) && Number.isFinite(Number(savedLocation.lon))) {
            this.currentLocation = savedLocation;
          }
        } catch (error) {
          logger.warn('WeatherService', 'No se pudo leer ubicación de localStorage', error);
        }
      }
      
      if (!this.currentLocation) {
        // Usar ubicación por defecto (La Habana, Cuba)
        this.currentLocation = {
          lat: 23.1136,
          lon: -82.3666,
          name: 'La Habana, Cuba'
        };
      }
      
      // Guardar en ambos almacenes para persistir tras recargar
      try {
        localStorage.setItem('pladen_location', JSON.stringify(this.currentLocation));
      } catch (error) {
        logger.warn('WeatherService', 'No se pudo guardar ubicación en localStorage', error);
      }
      await dbManager.saveLocation(this.currentLocation);
      
      logger.info('WeatherService', 'Servicio meteorológico inicializado', this.currentLocation);
      
      // Mostrar la fecha de los últimos datos guardados aunque el servicio no esté activo
      const latestStored = await dbManager.getLatestWeatherData(this.currentLocation.name);
      if (latestStored && latestStored.timestamp) {
        this.lastUpdate = new Date(latestStored.timestamp);
        this.updateLastUpdateDisplay(latestStored.timestamp);
      }
    } catch (error) {
      logger.error('WeatherService', 'Error al inicializar servicio meteorológico', error);
      PLADEN.showAlert('Error al inicializar servicio meteorológico', 'error');
    }
  }

  // Leer configuración FV actual (inclinación y orientación)
  getPvSettings() {
    let pv = null;
    if (window.solarService && window.solarService.systemConfig && window.solarService.systemConfig.pv) {
      pv = window.solarService.systemConfig.pv;
    } else {
      try {
        pv = JSON.parse(localStorage.getItem('pladen_pv_config') || 'null');
      } catch (error) {
        pv = null;
      }
    }
    
    const tiltRaw = Number(pv && pv.tiltDeg);
    const azimuthRaw = Number(pv && pv.azimuthDeg);
    const tiltDeg = Number.isFinite(tiltRaw) ? Math.max(0, Math.min(90, tiltRaw)) : 20;
    const azimuthDeg = Number.isFinite(azimuthRaw)
      ? ((azimuthRaw % 360) + 360) % 360
      : 180;
    const panelPower = Number(pv && pv.panelPower);
    const quantityRaw = Number(pv && pv.quantity);
    const factorRaw = Number(pv && pv.performanceFactor);
    const configPanelPower = Number(
      window.solarService && window.solarService.systemConfig && window.solarService.systemConfig.panel
        ? window.solarService.systemConfig.panel.power
        : NaN
    );
    return {
      tiltDeg,
      azimuthDeg,
      panelPower: Number.isFinite(panelPower) && panelPower > 0
        ? panelPower
        : (Number.isFinite(configPanelPower) && configPanelPower > 0 ? configPanelPower : 500),
      quantity: Number.isFinite(quantityRaw) && quantityRaw >= 1 ? quantityRaw : 1,
      performanceFactor: Number.isFinite(factorRaw) ? Math.max(0.1, Math.min(1, factorRaw)) : 0.82
    };
  }

  // Convertir azimut brújula (0=N, 90=E, 180=S, 270=O) a convención Open-Meteo (0=S, -90=E, 90=O, ±180=N)
  compassToOpenMeteoAzimuth(azimuthDeg) {
    const compass = ((Number(azimuthDeg) || 0) % 360 + 360) % 360;
    let om = compass - 180;
    if (om < -180) om += 360;
    if (om > 180) om -= 360;
    return om;
  }

  // Invalidar caché en memoria (por cambio de ubicación o configuración FV)
  invalidateCache() {
    this.cache = null;
    this.cacheKey = null;
    this.cacheTimestamp = 0;
    this.cacheQuality = 0;
  }

  // Obtener datos meteorológicos
  async getWeatherData(lat = null, lon = null) {
    const location = lat && lon ? { lat, lon } : this.currentLocation;
    
    if (!location) {
      throw new Error('No se ha definido ubicación');
    }
    
    // Usar caché si sigue vigente según la calidad de los datos
    const pvSettings = this.getPvSettings();
    const cacheKey = `${location.lat},${location.lon},${pvSettings.tiltDeg},${pvSettings.azimuthDeg}`;
    if (this.cache && this.cacheKey === cacheKey) {
      const age = Date.now() - this.cacheTimestamp;
      if (age < this.getCacheTTL()) {
        logger.debug('WeatherService', 'Datos meteorológicos servidos desde caché', {
          ageMinutes: +(age / 60000).toFixed(1),
          quality: this.cacheQuality
        });
        return this.cache;
      }
    }
    
    // Servicios realmente disponibles: los que requieren API key solo si está configurada
    const availableServices = [];
    for (const service of this.services) {
      if (!service.enabled) continue;
      if (service.requiresApiKey) {
        let apiKey = null;
        try {
          apiKey = await PLADEN.getApiKey(service.name);
        } catch (error) {
          logger.warn('WeatherService', `No se pudo leer API key de ${service.name}`, error);
        }
        if (!apiKey) {
          logger.info('WeatherService', `${service.name} omitido: API key no configurada`);
          continue;
        }
      }
      availableServices.push(service);
    }
    this.lastAttemptedServices = availableServices.map(service => service.name);
    
    // Probar servicios en orden de prioridad
    for (const service of availableServices) {
      try {
        logger.debug('WeatherService', `Intentando obtener datos de ${service.name}`, location);
        
        let data = null;
        if (service.name === 'open-meteo') {
          data = await this.getOpenMeteoData(location);
        } else if (service.name === 'weatherapi') {
          data = await this.getWeatherApiData(location);
        }
        
        if (data && this.validateWeatherData(data)) {
          this.cache = data;
          this.cacheKey = cacheKey;
          this.cacheTimestamp = Date.now();
          this.cacheQuality = this.assessDataQuality(data);
          return data;
        }
        
        if (data) {
          logger.warn(
            'WeatherService',
            `Datos inválidos de ${service.name}; probando siguiente servicio`,
            this.describeValidationFailure(data)
          );
        }
      } catch (error) {
        logger.warn('WeatherService', `Error en ${service.name}`, error);
        continue;
      }
    }
    
    throw new Error('Todos los servicios meteorológicos fallaron');
  }

  // Detalle de una respuesta que no pasa la validación (para diagnóstico)
  describeValidationFailure(data) {
    if (!data) return { reason: 'respuesta vacía' };
    const expectedDays = {
      today: new Date().toDateString(),
      tomorrow: this.getTomorrowDateString(),
      afterTomorrow: this.getAfterTomorrowDateString()
    };
    const failedDays = Object.keys(expectedDays).filter(key => {
      const day = data[key];
      if (!day || !Array.isArray(day.hourly) || day.hourly.length === 0) return true;
      return !day.hourly.some(h =>
        Number.isFinite(h.irradiance) &&
        h.irradiance >= this.validRanges.irradiance.min &&
        h.irradiance <= this.validRanges.irradiance.max
      );
    });
    return {
      failedDays,
      expectedDays,
      sourceMeta: this.sourceMeta.get(data) || null
    };
  }

  // Tiempo de caché dinámico: mejor calidad -> mayor vigencia
  getCacheTTL() {
    const quality = Math.max(0, Math.min(1, this.cacheQuality || 0));
    return this.minCacheTTL + (this.maxCacheTTL - this.minCacheTTL) * quality;
  }

  // Validar número dentro de rango; devuelve null si es inválido
  validNumber(value, range) {
    const num = Number(value);
    if (!Number.isFinite(num)) return null;
    return Math.max(range.min, Math.min(range.max, num));
  }

  // Validar estructura y rangos de datos meteorológicos
  validateWeatherData(data) {
    if (!data || !data.today || !data.tomorrow || !data.afterTomorrow) {
      return false;
    }
    
    const validateDay = (day) => {
      if (!day || !Array.isArray(day.hourly) || day.hourly.length === 0) return false;
      return day.hourly.some(h =>
        Number.isFinite(h.irradiance) &&
        h.irradiance >= this.validRanges.irradiance.min &&
        h.irradiance <= this.validRanges.irradiance.max
      );
    };
    
    return validateDay(data.today) && validateDay(data.tomorrow) && validateDay(data.afterTomorrow);
  }

  // Puntuar calidad de datos (0..1) según cobertura y valores válidos
  assessDataQuality(data) {
    const days = [data.today, data.tomorrow, data.afterTomorrow].filter(Boolean);
    if (days.length === 0) return 0;
    
    let totalHours = 0;
    let validHours = 0;
    days.forEach(day => {
      const hourly = Array.isArray(day.hourly) ? day.hourly : [];
      totalHours += 24;
      validHours += hourly.filter(h =>
        Number.isFinite(h.irradiance) &&
        h.irradiance >= this.validRanges.irradiance.min &&
        h.irradiance <= this.validRanges.irradiance.max
      ).length;
    });
    
    return totalHours > 0 ? validHours / totalHours : 0;
  }

  // Fetch con reintentos y backoff exponencial
  async fetchWithRetry(url, options = {}) {
    let lastError;
    
    for (let attempt = 1; attempt <= this.retry.attempts; attempt++) {
      try {
        const response = await fetch(url, { cache: 'no-store', ...options });
        if (!response.ok) {
          const err = new Error(`HTTP error! status: ${response.status}`);
          err.status = response.status;
          // No reintentar errores de cliente (salvo 429)
          if (response.status >= 400 && response.status < 500 && response.status !== 429) {
            err.noRetry = true;
          }
          throw err;
        }
        return response;
      } catch (error) {
        lastError = error;
        if (error.noRetry || attempt === this.retry.attempts) break;
        
        const delay = Math.min(
          this.retry.baseDelay * Math.pow(2, attempt - 1),
          this.retry.maxDelay
        );
        logger.warn('WeatherService', `Reintento ${attempt}/${this.retry.attempts} en ${delay}ms`, {
          error: error.message
        });
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
    
    throw lastError;
  }

  // Obtener datos de Open-Meteo
  async getOpenMeteoData(location) {
    try {
      const pvSettings = this.getPvSettings();
      const omAzimuth = this.compassToOpenMeteoAzimuth(pvSettings.azimuthDeg);
      const url = `${this.services[0].baseUrl}?latitude=${location.lat}&longitude=${location.lon}&hourly=shortwave_radiation_instant,temperature_2m,cloud_cover&minutely_15=shortwave_radiation_instant,global_tilted_irradiance_instant&tilt=${pvSettings.tiltDeg}&azimuth=${omAzimuth}&timezone=auto&forecast_days=3`;
      
      const response = await this.fetchWithRetry(url);
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const data = await response.json();
      
      // Procesar datos
      const processedData = this.processOpenMeteoData(data, location, pvSettings);
      
      // Guardar en base de datos
      await dbManager.saveWeatherData({
        ...processedData,
        source: 'open-meteo',
        timestamp: new Date().toISOString()
      });
      
      return processedData;
    } catch (error) {
      logger.error('WeatherService', 'Error en Open-Meteo', error);
      return null;
    }
  }

  // Obtener datos de WeatherAPI
  async getWeatherApiData(location) {
    try {
      const apiKey = await PLADEN.getApiKey('weatherapi');
      if (!apiKey) {
        throw new Error('API key de WeatherAPI no configurada');
      }
      
      const url = `${this.services[1].baseUrl}?key=${apiKey}&q=${location.lat},${location.lon}&days=3&aqi=no`;
      
      const response = await this.fetchWithRetry(url);
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const data = await response.json();
      
      // Procesar datos
      const processedData = this.processWeatherApiData(data, location);
      
      // Guardar en base de datos
      await dbManager.saveWeatherData({
        ...processedData,
        source: 'weatherapi',
        timestamp: new Date().toISOString()
      });
      
      return processedData;
    } catch (error) {
      logger.error('WeatherService', 'Error en WeatherAPI', error);
      return null;
    }
  }

  // Procesar datos de Open-Meteo
  processOpenMeteoData(data, location, pvSettings = this.getPvSettings()) {
    const hourly = data && data.hourly;
    if (!hourly || !Array.isArray(hourly.time) || !Array.isArray(hourly.shortwave_radiation_instant)) {
      throw new Error('Respuesta de Open-Meteo incompleta');
    }
    const now = new Date();
    
    // Agrupar por día
    const dailyData = this.groupByDay(hourly.time, hourly.shortwave_radiation_instant);
    
    // Datos cada 15 minutos (si el proveedor los entrega)
    const minutely = data.minutely_15;
    const quarterData = (minutely && Array.isArray(minutely.time) && Array.isArray(minutely.shortwave_radiation_instant))
      ? this.groupByDay(minutely.time, minutely.shortwave_radiation_instant)
      : {};
    const tiltedQuarterData = (minutely && Array.isArray(minutely.time) && Array.isArray(minutely.global_tilted_irradiance_instant))
      ? this.groupByDay(minutely.time, minutely.global_tilted_irradiance_instant)
      : {};
    
    const buildDay = (dateStr) => {
      const day = this.processDayData(dailyData[dateStr]);
      day.quarterHourly = this.processQuarterHourly(quarterData[dateStr], day.hourly);
      day.quarterHourlyTilted = this.processQuarterHourlyTilted(tiltedQuarterData[dateStr], day.quarterHourly);
      return day;
    };
    
    // Calcular datos para los próximos 3 días
    const forecast = {
      location: {
        lat: location.lat,
        lon: location.lon,
        name: location.name
      },
      pvSettings: { ...pvSettings },
      current: this.calculateCurrentData(hourly, now),
      today: buildDay(now.toDateString()),
      tomorrow: buildDay(this.getTomorrowDateString()),
      afterTomorrow: buildDay(this.getAfterTomorrowDateString()),
      timestamp: now.toISOString()
    };
    this.sourceMeta.set(forecast, {
      source: 'open-meteo',
      first: Array.isArray(hourly.time) ? hourly.time[0] : null,
      last: Array.isArray(hourly.time) ? hourly.time[hourly.time.length - 1] : null,
      days: Object.keys(dailyData)
    });
    
    return forecast;
  }

  // Procesar datos de WeatherAPI
  processWeatherApiData(data, location) {
    const now = new Date();
    
    // Procesar datos actuales
    const current = {
      temperature: data.current.temp_c,
      cloudCover: data.current.cloud,
      irradiance: this.estimateIrradiance(data.current.cloud),
      timestamp: data.current.last_updated
    };
    
    // Procesar pronóstico
    const forecast = data.forecast.forecastday;
    
    const today = this.processWeatherApiDay(forecast[0], now);
    const tomorrow = this.processWeatherApiDay(forecast[1], this.getTomorrowDate());
    const afterTomorrow = this.processWeatherApiDay(forecast[2], this.getAfterTomorrowDate());
    
    // WeatherAPI no entrega 15 min: derivar de las horas
    today.quarterHourly = this.buildQuarterHourlyFromHourly(today.hourly);
    tomorrow.quarterHourly = this.buildQuarterHourlyFromHourly(tomorrow.hourly);
    afterTomorrow.quarterHourly = this.buildQuarterHourlyFromHourly(afterTomorrow.hourly);
    
    // Sin datos inclinados del proveedor: aproximar desde la serie horizontal
    today.quarterHourlyTilted = this.buildQuarterHourlyTiltedFromHorizontal(today.quarterHourly);
    tomorrow.quarterHourlyTilted = this.buildQuarterHourlyTiltedFromHorizontal(tomorrow.quarterHourly);
    afterTomorrow.quarterHourlyTilted = this.buildQuarterHourlyTiltedFromHorizontal(afterTomorrow.quarterHourly);
    
    const pvSettings = this.getPvSettings();
    
    const result = {
      location: {
        lat: location.lat,
        lon: location.lon,
        name: location.name
      },
      pvSettings: { ...pvSettings },
      current,
      today,
      tomorrow,
      afterTomorrow,
      timestamp: now.toISOString()
    };
    const rawDays = Array.isArray(forecast)
      ? forecast.map(day => (day && day.date) || null)
      : [];
    this.sourceMeta.set(result, {
      source: 'weatherapi',
      days: rawDays
    });
    return result;
  }

  // Agrupar datos por día
  groupByDay(times, values) {
    const grouped = {};
    const range = this.validRanges.irradiance;
    
    for (let i = 0; i < times.length; i++) {
      const date = new Date(times[i]).toDateString();
      if (!grouped[date]) {
        grouped[date] = [];
      }
      const value = this.validNumber(values[i], range);
      grouped[date].push(value === null ? 0 : value);
    }
    
    return grouped;
  }

  // Etiqueta de hora para un índice de 15 minutos
  quarterTimeLabel(index) {
    const hours = Math.floor(index / 4);
    const minutes = String((index % 4) * 15).padStart(2, '0');
    return `${hours}:${minutes}`;
  }

  // Procesar serie de 15 minutos; si no existe, derivar de datos horarios
  processQuarterHourly(values, hourlyFallback) {
    if (Array.isArray(values) && values.length >= 96) {
      const range = this.validRanges.irradiance;
      return values.slice(0, 96).map((value, index) => {
        const clean = this.validNumber(value, range);
        return {
          hour: index / 4,
          irradiance: clean === null ? 0 : clean,
          time: this.quarterTimeLabel(index)
        };
      });
    }
    return this.buildQuarterHourlyFromHourly(hourlyFallback);
  }

  // Procesar serie inclinada de 15 minutos; si no existe, aproximar desde horizontal
  processQuarterHourlyTilted(values, quarterHourlyFallback) {
    if (Array.isArray(values) && values.length >= 96) {
      const range = this.validRanges.irradiance;
      return values.slice(0, 96).map((value, index) => {
        const clean = this.validNumber(value, range);
        return {
          hour: index / 4,
          irradiance: clean === null ? 0 : clean,
          time: this.quarterTimeLabel(index),
          estimated: false
        };
      });
    }
    return this.buildQuarterHourlyTiltedFromHorizontal(quarterHourlyFallback);
  }

  // Aproximación cuando el proveedor no entrega irradiancia inclinada
  buildQuarterHourlyTiltedFromHorizontal(quarterHourly) {
    const source = Array.isArray(quarterHourly) ? quarterHourly : [];
    const result = [];
    for (let i = 0; i < 96; i++) {
      const item = source[i];
      const value = item && Number.isFinite(Number(item.irradiance)) ? Number(item.irradiance) : 0;
      result.push({
        hour: i / 4,
        irradiance: value,
        time: this.quarterTimeLabel(i),
        estimated: true
      });
    }
    return result;
  }

  // Construir 96 intervalos de 15 minutos a partir de 24 datos horarios
  buildQuarterHourlyFromHourly(hourly) {
    const list = Array.isArray(hourly) ? hourly : [];
    const result = [];
    for (let i = 0; i < 96; i++) {
      const hourIndex = Math.floor(i / 4);
      const hourData = list.find(h => Math.floor(h.hour) === hourIndex);
      result.push({
        hour: i / 4,
        irradiance: hourData ? (Number(hourData.irradiance) || 0) : 0,
        time: this.quarterTimeLabel(i)
      });
    }
    return result;
  }

  // Calcular datos actuales
  calculateCurrentData(hourly, now) {
    const currentHour = now.getHours();
    const irradianceIndex = currentHour;
    const tempRaw = Array.isArray(hourly.temperature_2m) ? hourly.temperature_2m[irradianceIndex] : null;
    const cloudRaw = Array.isArray(hourly.cloud_cover) ? hourly.cloud_cover[irradianceIndex] : null;
    const irradianceRaw = Array.isArray(hourly.shortwave_radiation_instant) ? hourly.shortwave_radiation_instant[irradianceIndex] : null;
    
    const temperature = this.validNumber(tempRaw, this.validRanges.temperature);
    const cloudCover = this.validNumber(cloudRaw, this.validRanges.cloudCover);
    const irradiance = this.validNumber(irradianceRaw, this.validRanges.irradiance);
    
    return {
      temperature: temperature === null ? 0 : temperature,
      cloudCover: cloudCover === null ? 0 : cloudCover,
      irradiance: irradiance === null ? 0 : irradiance,
      timestamp: now.toISOString()
    };
  }

  // Procesar datos de un día
  processDayData(hourlyData) {
    if (!hourlyData || hourlyData.length === 0) {
      return {
        maxIrradiance: 0,
        totalEnergy: 0,
        sunHours: 0,
        hourly: []
      };
    }
    
    const range = this.validRanges.irradiance;
    const clean = hourlyData.map(v => {
      const num = this.validNumber(v, range);
      return num === null ? 0 : num;
    });
    
    // Calcular estadísticas
    const maxIrradiance = Math.max(...clean);
    const totalEnergy = clean.reduce((sum, value) => sum + value, 0) / 1000; // Convertir a kWh
    const sunHours = clean.filter(value => value > 100).length / (clean.length > 24 ? 2 : 1); // Horas con >100 W/m²
    
    // Datos por hora (Open-Meteo entrega 24 valores/día; algunos proveedores 48)
    const step = clean.length > 24 ? 0.5 : 1;
    const hourly = clean.map((value, index) => {
      const hour = index * step;
      const hourIndex = Math.floor(hour);
      const isHalf = hour % 1 !== 0;
      
      return {
        hour,
        irradiance: value,
        percentage: maxIrradiance > 0 ? (value / maxIrradiance) * 100 : 0,
        time: `${hourIndex}:${isHalf ? '30' : '00'}`
      };
    });
    
    return {
      maxIrradiance,
      totalEnergy,
      sunHours,
      hourly
    };
  }

  // Procesar día de WeatherAPI
  processWeatherApiDay(dayData, date) {
    const hours = dayData && Array.isArray(dayData.hour) ? dayData.hour : [];
    const hourly = hours.map(hour => {
      const temp = this.validNumber(hour.temp_c, this.validRanges.temperature);
      const cloud = this.validNumber(hour.cloud, this.validRanges.cloudCover);
      const irradiance = this.estimateIrradiance(cloud === null ? 0 : cloud);
      
      return {
        hour: new Date(hour.time).getHours(),
        irradiance,
        temperature: temp === null ? 0 : temp,
        cloudCover: cloud === null ? 0 : cloud
      };
    });
    
    const maxIrradiance = hourly.length > 0 ? Math.max(...hourly.map(h => h.irradiance)) : 0;
    const totalEnergy = hourly.reduce((sum, h) => sum + h.irradiance, 0) / 1000;
    const sunHours = hourly.filter(h => h.irradiance > 100).length;
    
    return {
      maxIrradiance,
      totalEnergy,
      sunHours,
      hourly
    };
  }

  // Estimar irradiancia a partir de cobertura de nubes
  estimateIrradiance(cloudCover) {
    const cloud = this.validNumber(cloudCover, this.validRanges.cloudCover);
    // Fórmula simplificada: irradiancia = 1000 * (1 - cloudCover/100) * 0.8
    const baseIrradiance = 1000;
    const cloudFactor = 1 - ((cloud === null ? 0 : cloud) / 100) * 0.8;
    return Math.max(0, this.validNumber(baseIrradiance * cloudFactor, this.validRanges.irradiance) || 0);
  }

  // Obtener fecha de mañana
  getTomorrowDateString() {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.toDateString();
  }

  // Obtener fecha de pasado mañana
  getAfterTomorrowDateString() {
    const afterTomorrow = new Date();
    afterTomorrow.setDate(afterTomorrow.getDate() + 2);
    return afterTomorrow.toDateString();
  }

  // Obtener objeto Date de mañana
  getTomorrowDate() {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow;
  }

  // Obtener objeto Date de pasado mañana
  getAfterTomorrowDate() {
    const afterTomorrow = new Date();
    afterTomorrow.setDate(afterTomorrow.getDate() + 2);
    return afterTomorrow;
  }

  // Actualizar datos
  async updateWeatherData() {
    try {
      const data = await this.getWeatherData();
      this.lastUpdate = new Date();
      
      // Actualizar UI
      this.updateUI(data);
      
      logger.info('WeatherService', 'Datos meteorológicos actualizados', {
        source: data.source || 'desconocido',
        timestamp: this.lastUpdate.toISOString()
      });
    } catch (error) {
      logger.error('WeatherService', 'Error al actualizar datos meteorológicos', error);
      
      // Aviso proactivo con los servicios realmente intentados
      const attempted = Array.isArray(this.lastAttemptedServices) ? this.lastAttemptedServices : [];
      const detail = attempted.length > 0
        ? `fallaron: ${attempted.join(', ')}`
        : 'no hay servicios meteorológicos disponibles';
      PLADEN.showAlert(
        `No se pudieron actualizar los datos meteorológicos (${detail})`,
        'error'
      );
      
      // Intentar usar datos almacenados en la base de datos
      let fallbackData = await dbManager.getLatestWeatherData(this.currentLocation.name);
      
      // Si no hay datos en DB, usar caché en memoria aunque esté vencida
      if (!fallbackData && this.cache) {
        logger.warn('WeatherService', 'Usando caché en memoria vencida como último recurso');
        fallbackData = this.cache;
      }
      
      if (fallbackData) {
        this.updateUI(fallbackData);
        this.showOldDataWarning(fallbackData);
      } else {
        logger.warn('WeatherService', 'Sin datos meteorológicos disponibles para mostrar');
      }
    }
  }

  // Actualizar interfaz de usuario
  updateUI(data) {
    // Actualizar fecha y hora de la última actualización
    if (data && data.timestamp) {
      this.updateLastUpdateDisplay(data.timestamp);
    }
    
    // Actualizar gráfico primero: solarService.updateMainChart recalcula las
    // métricas de energía con la configuración FV actual (panel, cantidad, etc.)
    this.updateChart(data);
    
    // Respaldo de métricas solo si el servicio solar no está disponible
    if (!window.solarService || typeof window.solarService.updateEnergyMetrics !== 'function') {
      this.updateEnergyMetrics(data);
    }
    
    // Actualizar producción real
    if (window.solarService && window.solarService.updateRealProduction) {
      window.solarService.updateRealProduction(data);
    }
    
    // Actualizar pronóstico
    this.updateForecast(data);
    
    // Actualizar estado de conexión
    this.updateConnectionStatus(true);
  }

  // Mostrar fecha y hora de la última actualización de datos
  updateLastUpdateDisplay(timestamp) {
    const el = document.getElementById('lastUpdate');
    if (!el) return;
    
    if (!timestamp) {
      el.textContent = 'Última actualización: --';
      el.removeAttribute('title');
      return;
    }
    
    const date = new Date(timestamp);
    if (isNaN(date.getTime())) {
      el.textContent = 'Última actualización: --';
      return;
    }
    
    const formatted = date.toLocaleString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
    el.textContent = `Última actualización: ${formatted}`;
    el.title = date.toISOString();
  }

  // Actualizar métricas de energía
  updateEnergyMetrics(data) {
    const now = new Date();
    const todayData = data.today;
    
    // Calcular energía recibida hasta ahora
    const currentHour = now.getHours();
    const energyReceived = data.today.hourly
      .filter(h => h.hour <= currentHour)
      .reduce((sum, h) => sum + h.irradiance, 0) / 1000;
    
    // Calcular energía estimada para el resto del día
    const energyEstimated = data.today.hourly
      .filter(h => h.hour > currentHour)
      .reduce((sum, h) => sum + h.irradiance, 0) / 1000;
    
    // Actualizar UI
    document.getElementById('energyReceived').textContent = `${energyReceived.toFixed(2)} kWh`;
    document.getElementById('energyEstimated').textContent = `${energyEstimated.toFixed(2)} kWh`;
    document.getElementById('totalEnergy').textContent = `${(energyReceived + energyEstimated).toFixed(2)} kWh`;
  }

  // Actualizar gráfico
  updateChart(data) {
    // Implementar actualización del gráfico principal
    if (window.solarService) {
      window.solarService.updateMainChart(data);
    }
  }

  // Actualizar pronóstico
  updateForecast(data) {
    if (!data) return;
    
    const getProduction = (day) => {
      if (!day) return 0;
      if (window.solarService && typeof window.solarService.calculateDayPvProduction === 'function') {
        return window.solarService.calculateDayPvProduction(day);
      }
      const pv = this.getPvSettings();
      const pvPowerKW = ((Number(pv.panelPower) || 500) * (Number(pv.quantity) || 1)) / 1000;
      const factor = Number.isFinite(Number(pv.performanceFactor)) ? Number(pv.performanceFactor) : 0.82;
      const series = Array.isArray(day.quarterHourlyTilted) && day.quarterHourlyTilted.length >= 96
        ? day.quarterHourlyTilted
        : (Array.isArray(day.quarterHourly) && day.quarterHourly.length >= 96 ? day.quarterHourly : null);
      if (series) {
        return series.slice(0, 96).reduce((sum, item) => {
          const irr = Number(item && item.irradiance) || 0;
          return sum + Math.max(0, (irr / 1000) * pvPowerKW * 0.25 * factor);
        }, 0);
      }
      const hourlyList = Array.isArray(day.hourly) ? day.hourly : [];
      const stepHours = hourlyList.length > 24 ? 0.5 : 1;
      return hourlyList.reduce((sum, item) => {
        const irr = Number(item && item.irradiance) || 0;
        return sum + Math.max(0, (irr / 1000) * pvPowerKW * stepHours * factor);
      }, 0);
    };
    
    const getMaxProduction = (day) => {
      if (!day) return 0;
      if (window.solarService && typeof window.solarService.calculateDayMaxProduction === 'function') {
        return window.solarService.calculateDayMaxProduction(day);
      }
      const pv = this.getPvSettings();
      const pvPowerKW = ((Number(pv.panelPower) || 500) * (Number(pv.quantity) || 1)) / 1000;
      const sunHours = Number.isFinite(Number(day.sunHours))
        ? Number(day.sunHours)
        : (Array.isArray(day.hourly) ? day.hourly.filter(h => Number(h && h.irradiance) > 100).length : 0);
      return Math.max(0, pvPowerKW * sunHours);
    };
    
    const setText = (id, value) => {
      const el = document.getElementById(id);
      if (el) el.textContent = value;
    };
    
    // Hoy
    setText('sunHours', `${data.today ? data.today.sunHours : 0}h`);
    setText('maxProduction', `${getMaxProduction(data.today).toFixed(2)} kWh`);
    setText('totalProduction', `${getProduction(data.today).toFixed(2)} kWh`);
    
    // Mañana
    setText('tomorrowSunHours', `${data.tomorrow ? data.tomorrow.sunHours : 0}h`);
    setText('tomorrowMaxProduction', `${getMaxProduction(data.tomorrow).toFixed(2)} kWh`);
    setText('tomorrowTotalProduction', `${getProduction(data.tomorrow).toFixed(2)} kWh`);
    
    // Pasado mañana
    setText('afterSunHours', `${data.afterTomorrow ? data.afterTomorrow.sunHours : 0}h`);
    setText('afterMaxProduction', `${getMaxProduction(data.afterTomorrow).toFixed(2)} kWh`);
    setText('afterTotalProduction', `${getProduction(data.afterTomorrow).toFixed(2)} kWh`);
  }

  // Mostrar advertencia de datos antiguos
  showOldDataWarning(data) {
    const now = new Date();
    const dataTime = new Date(data.timestamp);
    const hoursOld = (now - dataTime) / (1000 * 60 * 60);
    
    if (hoursOld > 1) {
      PLADEN.showAlert(`Datos meteorológicos desactualizados (hace ${hoursOld.toFixed(1)} horas)`, 'warning');
    }
  }

  // Actualizar estado de conexión
  updateConnectionStatus(online) {
    const statusDot = document.getElementById('connectionStatus');
    const statusText = document.getElementById('statusText');
    
    if (online) {
      statusDot.classList.add('online');
      statusDot.classList.remove('offline');
      statusText.textContent = 'Conectado';
    } else {
      statusDot.classList.add('offline');
      statusDot.classList.remove('online');
      statusText.textContent = 'Sin conexión';
    }
  }

  // Iniciar servicio
  async start() {
    if (this.isRunning) return;
    
    this.isRunning = true;
    logger.info('WeatherService', 'Iniciando servicio meteorológico', {
      firstUpdate: this.firstUpdate,
      intervalMinutes: this.updateInterval / 60000
    });
    
    // Actualizar inmediatamente si es la primera vez
    if (this.firstUpdate) {
      await this.updateWeatherData();
      this.firstUpdate = false; // Marcar que ya no es la primera actualización
    } else {
      // Si no es la primera vez, esperar 15 minutos antes de la primera actualización
      this.updateTimeout = setTimeout(() => {
        this.updateTimeout = null;
        this.updateWeatherData();
      }, this.updateInterval);
    }
    
    // Configurar actualizaciones periódicas
    this.updateTimer = setInterval(() => {
      this.updateWeatherData();
    }, this.updateInterval);
    
    logger.info('WeatherService', 'Servicio meteorológico iniciado');
  }

  // Detener servicio
  stop() {
    if (!this.isRunning) return;
    
    this.isRunning = false;
    
    if (this.updateTimer) {
      clearInterval(this.updateTimer);
      this.updateTimer = null;
    }
    
    if (this.updateTimeout) {
      clearTimeout(this.updateTimeout);
      this.updateTimeout = null;
    }
    
    logger.info('WeatherService', 'Servicio meteorológico detenido');
  }
  
  // Reiniciar indicador de primera actualización
  resetFirstUpdate() {
    this.firstUpdate = true;
  }

  // Cambiar ubicación
  async setLocation(lat, lon, name) {
    this.currentLocation = { lat, lon, name };
    
    // Invalidar caché porque cambió la ubicación
    this.cache = null;
    this.cacheKey = null;
    this.cacheTimestamp = 0;
    this.cacheQuality = 0;
    
    // Respaldo inmediato para sobrevivir recargas
    try {
      localStorage.setItem('pladen_location', JSON.stringify(this.currentLocation));
    } catch (error) {
      logger.warn('WeatherService', 'No se pudo guardar ubicación en localStorage', error);
    }
    
    try {
      await dbManager.saveLocation(this.currentLocation);
    } catch (error) {
      logger.warn('WeatherService', 'No se pudo guardar ubicación en IndexedDB', error);
    }
    
    // Actualizar datos
    if (this.isRunning) {
      await this.updateWeatherData();
    }
  }
}

// Crear instancia global del servicio meteorológico
const weatherService = new WeatherService();

// Exportar para uso global
window.weatherService = weatherService;