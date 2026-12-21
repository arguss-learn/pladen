// Gestión de base de datos IndexedDB para PLADEN

class DatabaseManager {
  constructor() {
    this.dbName = 'pladenDB';
    this.dbVersion = 1;
    this.db = null;
    
    // Definir las tablas
    this.tables = {
      weatherData: {
        keyPath: 'id',
        indexes: {
          location: 'location',
          timestamp: 'timestamp',
          date: 'date'
        }
      },
      systemConfig: {
        keyPath: 'id',
        indexes: {
          type: 'type'
        }
      },
      location: {
        keyPath: 'id',
        indexes: {
          name: 'name'
        }
      },
      energyData: {
        keyPath: 'id',
        indexes: {
          date: 'date',
          location: 'location'
        }
      }
    };
  }

  // Inicializar la base de datos
  async init() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, this.dbVersion);
      
      request.onerror = (event) => {
        logger.error('DB', 'Error al abrir la base de datos:', event.target.error);
        reject(event.target.error);
      };
      
      request.onsuccess = (event) => {
        this.db = event.target.result;
        logger.info('DB', 'Base de datos inicializada');
        resolve();
      };
      
      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        
        // Crear tablas si no existen
        Object.keys(this.tables).forEach(tableName => {
          if (!db.objectStoreNames.contains(tableName)) {
            const objectStore = db.createObjectStore(tableName, {
              keyPath: this.tables[tableName].keyPath,
              autoIncrement: true
            });
            
            // Crear índices
            Object.keys(this.tables[tableName].indexes).forEach(indexName => {
              objectStore.createIndex(
                indexName,
                this.tables[tableName].indexes[indexName],
                { unique: false }
              );
            });
          }
        });
        
        logger.info('DB', 'Estructura de base de datos creada');
      };
    });
  }

  // Guardar datos
  async save(tableName, data) {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([tableName], 'readwrite');
      const objectStore = transaction.objectStore(tableName);
      
      const request = objectStore.add(data);
      
      request.onsuccess = (event) => {
        resolve(event.target.result);
      };
      
      request.onerror = (event) => {
        reject(event.target.error);
      };
    });
  }

  // Actualizar datos
  async update(tableName, id, data) {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([tableName], 'readwrite');
      const objectStore = transaction.objectStore(tableName);
      
      const request = objectStore.put({ ...data, id });
      
      request.onsuccess = (event) => {
        resolve(event.target.result);
      };
      
      request.onerror = (event) => {
        reject(event.target.error);
      };
    });
  }

  // Obtener datos por ID
  async getById(tableName, id) {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([tableName], 'readonly');
      const objectStore = transaction.objectStore(tableName);
      
      const request = objectStore.get(id);
      
      request.onsuccess = (event) => {
        resolve(event.target.result);
      };
      
      request.onerror = (event) => {
        reject(event.target.error);
      };
    });
  }

  // Obtener todos los datos
  async getAll(tableName) {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([tableName], 'readonly');
      const objectStore = transaction.objectStore(tableName);
      
      const request = objectStore.getAll();
      
      request.onsuccess = (event) => {
        resolve(event.target.result);
      };
      
      request.onerror = (event) => {
        reject(event.target.error);
      };
    });
  }

  // Obtener datos por índice
  async getByIndex(tableName, indexName, value) {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([tableName], 'readonly');
      const objectStore = transaction.objectStore(tableName);
      const index = objectStore.index(indexName);
      
      const request = index.getAll(value);
      
      request.onsuccess = (event) => {
        resolve(event.target.result);
      };
      
      request.onerror = (event) => {
        reject(event.target.error);
      };
    });
  }

  // Obtener datos por rango de fechas
  async getByDateRange(tableName, dateField, startDate, endDate) {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([tableName], 'readonly');
      const objectStore = transaction.objectStore(tableName);
      const index = objectStore.index(dateField);
      
      const request = index.openCursor(IDBRange.bound(
        startDate,
        endDate,
        false,
        false
      ));
      
      const results = [];
      
      request.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          results.push(cursor.value);
          cursor.continue();
        } else {
          resolve(results);
        }
      };
      
      request.onerror = (event) => {
        reject(event.target.error);
      };
    });
  }

  // Eliminar datos
  async delete(tableName, id) {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([tableName], 'readwrite');
      const objectStore = transaction.objectStore(tableName);
      
      const request = objectStore.delete(id);
      
      request.onsuccess = (event) => {
        resolve(event.target.result);
      };
      
      request.onerror = (event) => {
        reject(event.target.error);
      };
    });
  }

  // Eliminar todos los datos
  async clear(tableName) {
    return new Promise((resolve, reject) => {
      const transaction = this.db.transaction([tableName], 'readwrite');
      const objectStore = transaction.objectStore(tableName);
      
      const request = objectStore.clear();
      
      request.onsuccess = (event) => {
        resolve(event.target.result);
      };
      
      request.onerror = (event) => {
        reject(event.target.error);
      };
    });
  }

  // Normalizar ubicación a clave de índice válida (string)
  getLocationKey(location) {
    if (!location) return '';
    if (typeof location === 'string') return location;
    if (location.name) return location.name;
    if (location.lat !== undefined && location.lon !== undefined) {
      return `${location.lat},${location.lon}`;
    }
    return '';
  }

  // Obtener datos meteorológicos más recientes
  async getLatestWeatherData(location) {
    try {
      const key = this.getLocationKey(location);
      let data = await this.getByIndex('weatherData', 'location', key);
      
      // Compatibilidad: registros antiguos con location como objeto
      if (data.length === 0) {
        const all = await this.getAll('weatherData');
        data = all.filter(item => this.getLocationKey(item.location) === key);
      }
      
      if (data.length > 0) {
        // Ordenar por timestamp y devolver el más reciente
        data.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        return data[0];
      }
      return null;
    } catch (error) {
      logger.error('DB', 'Error al obtener datos meteorológicos:', error);
      return null;
    }
  }

  // Guardar datos meteorológicos
  async saveWeatherData(data) {
    try {
      const locationKey = this.getLocationKey(data.location);
      const record = { ...data, location: locationKey };
      
      // Verificar si ya existe un registro para esta ubicación y fecha
      const existing = await this.getByIndex('weatherData', 'location', locationKey);
      const today = new Date().toDateString();
      
      const existingToday = existing.find(item => 
        new Date(item.timestamp).toDateString() === today
      );
      
      if (existingToday) {
        // Actualizar registro existente
        return await this.update('weatherData', existingToday.id, record);
      } else {
        // Crear nuevo registro
        return await this.save('weatherData', record);
      }
    } catch (error) {
      logger.error('DB', 'Error al guardar datos meteorológicos:', error);
      throw error;
    }
  }

  // Comprimir datos históricos: conservar resumen y descartar hourly antiguo
  async compressOldWeatherData(daysOld = 1) {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysOld);
      
      const weatherData = await this.getAll('weatherData');
      const candidates = weatherData.filter(item =>
        new Date(item.timestamp) < cutoffDate && !item.compressed
      );
      
      let savedBytes = 0;
      
      for (const item of candidates) {
        const before = JSON.stringify(item).length;
        const compressed = {
          ...item,
          today: this.compressDaySummary(item.today),
          tomorrow: this.compressDaySummary(item.tomorrow),
          afterTomorrow: this.compressDaySummary(item.afterTomorrow),
          compressed: true
        };
        const after = JSON.stringify(compressed).length;
        savedBytes += Math.max(0, before - after);
        await this.update('weatherData', item.id, compressed);
      }
      
      if (candidates.length > 0) {
        logger.info('DB', `Datos meteorológicos comprimidos: ${candidates.length} registros, ~${(savedBytes / 1024).toFixed(1)} KB liberados`);
      }
      
      return { compressed: candidates.length, savedBytes };
    } catch (error) {
      logger.error('DB', 'Error al comprimir datos meteorológicos:', error);
      return { compressed: 0, savedBytes: 0 };
    }
  }

  // Mantener solo resumen diario, sin series horarias
  compressDaySummary(day) {
    if (!day) return day;
    return {
      maxIrradiance: day.maxIrradiance || 0,
      totalEnergy: day.totalEnergy || 0,
      sunHours: day.sunHours || 0,
      hourly: []
    };
  }

  // Guardar configuración del sistema
  async saveSystemConfig(config) {
    try {
      const existing = await this.getAll('systemConfig');
      if (existing.length > 0) {
        return await this.update('systemConfig', existing[0].id, config);
      } else {
        return await this.save('systemConfig', config);
      }
    } catch (error) {
      logger.error('DB', 'Error al guardar configuración del sistema:', error);
      throw error;
    }
  }

  // Obtener configuración del sistema
  async getSystemConfig() {
    try {
      const config = await this.getAll('systemConfig');
      return config.length > 0 ? config[0] : null;
    } catch (error) {
      logger.error('DB', 'Error al obtener configuración del sistema:', error);
      return null;
    }
  }

  // Guardar ubicación
  async saveLocation(location) {
    try {
      const existing = await this.getAll('location');
      if (existing.length > 0) {
        return await this.update('location', existing[0].id, location);
      } else {
        return await this.save('location', location);
      }
    } catch (error) {
      logger.error('DB', 'Error al guardar ubicación:', error);
      throw error;
    }
  }

  // Obtener ubicación guardada
  async getLocation() {
    try {
      const locations = await this.getAll('location');
      return locations.length > 0 ? locations[0] : null;
    } catch (error) {
      logger.error('DB', 'Error al obtener ubicación:', error);
      return null;
    }
  }

  // Guardar datos de energía
  async saveEnergyData(data) {
    try {
      return await this.save('energyData', data);
    } catch (error) {
      logger.error('DB', 'Error al guardar datos de energía:', error);
      throw error;
    }
  }

  // Obtener datos de energía por fecha
  async getEnergyDataByDate(date) {
    try {
      const startDate = new Date(date);
      startDate.setHours(0, 0, 0, 0);
      
      const endDate = new Date(date);
      endDate.setHours(23, 59, 59, 999);
      
      return await this.getByDateRange('energyData', 'timestamp', startDate, endDate);
    } catch (error) {
      logger.error('DB', 'Error al obtener datos de energía:', error);
      return [];
    }
  }

  // Limpiar datos antiguos
  async cleanOldData(daysToKeep = 3) {
    try {
      // Comprimir histórico antes de eliminar lo que excede la retención
      await this.compressOldWeatherData(1);
      
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysToKeep);
      
      // Limpiar datos meteorológicos
      const weatherData = await this.getAll('weatherData');
      const oldWeatherData = weatherData.filter(item => 
        new Date(item.timestamp) < cutoffDate
      );
      
      for (const item of oldWeatherData) {
        await this.delete('weatherData', item.id);
      }
      
      // Limpiar datos de energía
      const energyData = await this.getAll('energyData');
      const oldEnergyData = energyData.filter(item => 
        new Date(item.timestamp) < cutoffDate
      );
      
      for (const item of oldEnergyData) {
        await this.delete('energyData', item.id);
      }
      
      logger.info('DB', `Datos antiguos limpiados: ${oldWeatherData.length} registros meteorológicos, ${oldEnergyData.length} registros de energía`);
    } catch (error) {
      logger.error('DB', 'Error al limpiar datos antiguos:', error);
    }
  }
}

// Crear instancia global del gestor de base de datos
const dbManager = new DatabaseManager();

// Inicializar la base de datos cuando el DOM esté listo
document.addEventListener('DOMContentLoaded', async () => {
  try {
    await dbManager.init();
    logger.info('DB', 'Base de datos PLADEN inicializada correctamente');
  } catch (error) {
    logger.error('DB', 'Error al inicializar base de datos:', error);
    PLADEN.showAlert('Error al inicializar la base de datos', 'error');
  }
});

// Exportar para uso global
window.dbManager = dbManager;