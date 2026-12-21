# Documentación de API - PLADEN

## Servicios Meteorológicos

### Open-Meteo
**URL Base**: `https://api.open-meteo.com/v1/forecast`

**Parámetros**:
- `latitude`: Latitud de la ubicación
- `longitude`: Longitud de la ubicación
- `hourly`: Variables a obtener (irradiance_instant, temperature_2m, cloud_cover)
- `timezone`: Zona horaria (auto para detectar automáticamente)
- `forecast_days`: Días de pronóstico (máximo 16)

**Respuesta**:
```json
{
  "latitude": 23.1136,
  "longitude": -82.3666,
  "hourly": {
    "time": ["2024-01-01T00:00:00", ...],
    "irradiance_instant": [0, 100, ...],
    "temperature_2m": [25, 26, ...],
    "cloud_cover": [0, 10, ...]
  }
}
```

### WeatherAPI
**URL Base**: `https://api.weatherapi.com/v1/forecast.json`

**Parámetros**:
- `key`: API key (obligatorio)
- `q`: Ubicación (latitud,longitud)
- `days`: Días de pronóstico (máximo 10)
- `aqi`: Incluir calidad del aire (no/yes)

**Respuesta**:
```json
{
  "location": {
    "lat": 23.1136,
    "lon": -82.3666,
    "name": "La Habana, Cuba"
  },
  "current": {
    "temp_c": 26,
    "cloud": 10,
    "last_updated": "2024-01-01T12:00:00"
  },
  "forecast": {
    "forecastday": [
      {
        "hour": [
          {
            "time": "2024-01-01T00:00:00",
            "temp_c": 25,
            "cloud": 0,
            "will_it_rain": 0
          }
        ]
      }
    ]
  }
}
```

## Base de Datos IndexedDB

### Estructura de Tablas

#### weatherData
- **id**: Clave primaria (autoincremental)
- **location**: Nombre de la ubicación
- **timestamp**: Fecha y hora de los datos
- **date**: Fecha (para agrupar)
- **source**: Servicio meteorológico (open-meteo, weatherapi)
- **data**: Datos meteorológicos completos

#### systemConfig
- **id**: Clave primaria (autoincremental)
- **type**: Tipo de configuración (panel, battery, inverter)
- **config**: Objeto de configuración

#### location
- **id**: Clave primaria (autoincremental)
- **name**: Nombre de la ubicación
- **lat**: Latitud
- **lon**: Longitud

#### energyData
- **id**: Clave primaria (autoincremental)
- **location**: Nombre de la ubicación
- **timestamp**: Fecha y hora de los datos
- **date**: Fecha (para agrupar)
- **data**: Datos de energía completos

### Métodos Disponibles

#### dbManager.save(tableName, data)
Guarda datos en una tabla.

```javascript
await dbManager.save('weatherData', {
  location: 'La Habana',
  timestamp: new Date().toISOString(),
  source: 'open-meteo',
  data: weatherData
});
```

#### dbManager.getByIndex(tableName, indexName, value)
Obtiene datos por índice.

```javascript
const data = await dbManager.getByIndex('weatherData', 'location', 'La Habana');
```

#### dbManager.getByDateRange(tableName, dateField, startDate, endDate)
Obtiene datos por rango de fechas.

```javascript
const data = await dbManager.getByDateRange('energyData', 'timestamp', startDate, endDate);
```

## Servicios de la Aplicación

### WeatherService

#### Métodos
- `getWeatherData(lat, lon)`: Obtiene datos meteorológicos
- `start()`: Inicia el servicio de actualización
- `stop()`: Detiene el servicio
- `setLocation(lat, lon, name)`: Establece ubicación

#### Eventos
- Actualización automática cada 15 minutos
- Manejo de fallos de servicios
- Uso de datos almacenados sin conexión

#### Ejemplo
```javascript
// Obtener datos meteorológicos
const weatherData = await weatherService.getWeatherData(23.1136, -82.3666);

// Iniciar servicio
weatherService.start();

// Cambiar ubicación
await weatherService.setLocation(23.8, -82.5, 'Matanzas');
```

### SolarService

#### Métodos
- `calculateProduction(irradiance, panel)`: Calcula producción solar
- `simulateBatteryDay(weatherData)`: Simula carga de batería
- `saveSystemConfig(config)`: Guarda configuración del sistema
- `getSystemStatus()`: Obtiene estado actual del sistema

#### Configuración del Sistema
```javascript
const config = {
  panel: {
    power: 300, // Watts
    area: 2, // m²
    efficiency: 0.2
  },
  battery: {
    capacity: 5, // kWh
    currentCharge: 0, // kWh
    maxChargeRate: 3, // kW
    maxDischargeRate: 2 // kW
  },
  inverter: {
    power: 3, // kW
    efficiency: 0.95
  }
};
```

#### Ejemplo
```javascript
// Simular día completo
const simulation = await solarService.simulateBatteryDay(weatherData);

// Guardar configuración
await solarService.saveSystemConfig(config);

// Obtener estado del sistema
const status = solarService.getSystemStatus();
```

## Utilidades

### PLADEN Utils

#### Funciones Disponibles
- `formatNumber(num, decimals)`: Formatea números
- `formatDate(date)`: Formatea fechas
- `calculateSunPosition(latitude, longitude, date)`: Calcula posición del sol
- `calculateIrradiance(sunPosition, cloudCover)`: Calcula irradiancia
- `saveApiKey(service, key)`: Guarda API keys de forma segura
- `getApiKey(service)`: Obtiene API keys
- `showAlert(message, type)`: Muestra alertas
- `checkInternetConnection()`: Verifica conexión a internet

#### Ejemplo
```javascript
// Formatear número
const formatted = PLADEN.formatNumber(1234.5678, 2); // "1234.57"

// Calcular posición del sol
const sunPos = PLADEN.calculateSunPosition(23.1136, -82.3666, new Date());

// Mostrar alerta
PLADEN.showAlert('Mensaje de alerta', 'info');
```

## Ciclo de Vida de la Aplicación

1. **Inicialización**:
   - Cargar configuración guardada
   - Inicializar servicios
   - Verificar conexión

2. **Ejecución**:
   - Actualizar datos meteorológicos cada 15 minutos
   - Simular carga de batería
   - Actualizar interfaz de usuario

3. **Descarga**:
   - Guardar datos en IndexedDB
   - Limpiar datos antiguos
   - Mantener aplicación PWA funcional sin conexión

## Manejo de Errores

### Errores Comunes
- **Sin conexión a internet**: Usar datos almacenados
- **API keys inválidas**: Solicitar al usuario
- **Ubicación no disponible**: Usar ubicación por defecto
- **Datos corruptos**: Limpiar y recargar

### Estrategia de Resiliencia
- Reintentar automáticamente después de fallos
- Usar múltiples servicios meteorológicos
- Mantener historial local de datos
- Notificar al usuario sobre problemas

## Rendimiento

### Optimizaciones
- Almacenamiento en caché de datos meteorológicos
- Actualizaciones diferidas sin conexión
- Gráficos optimizados con Chart.js
- Service Worker para actualizaciones en segundo plano

### Limitaciones
- Máximo 3 días de datos almacenados
- Tamaño máximo de IndexedDB (~250MB)
- Actualizaciones cada 15 minutos (configurable)