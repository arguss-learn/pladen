// Sistema de logging para PLADEN

class Logger {
  constructor() {
    this.levels = { DEBUG: 0, INFO: 1, WARN: 2, ERROR: 3 };
    this.currentLevel = this.levels.INFO;
    this.logs = [];
    this.maxLogs = 1000;
    this.maxStoredLogs = 200;
    this.modules = new Set();
    
    // Log a archivo local: solo activo en entorno de desarrollo (localhost)
    // Se desactiva automáticamente en cualquier despliegue (dominio real).
    this.fileLoggingEnabled = this.shouldLogToFile();
    this.fileLogQueue = [];
    this.fileLogTimer = null;
    
    this.loadConfig();
  }
  
  // Detectar si estamos en entorno local de desarrollo
  shouldLogToFile() {
    try {
      if (typeof window === 'undefined' || !window.location) return false;
      if (window.PLADEN_DISABLE_FILE_LOG === true) return false;
      const host = window.location.hostname;
      const protocol = window.location.protocol;
      const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
      return isLocalHost && (protocol === 'http:' || protocol === 'https:');
    } catch (error) {
      return false;
    }
  }
  
  // Enviar entrada al servidor local de desarrollo (logs/pladen-debug.log)
  queueFileLog(logEntry) {
    if (!this.fileLoggingEnabled) return;
    
    this.fileLogQueue.push(logEntry);
    
    if (!this.fileLogTimer) {
      this.fileLogTimer = setTimeout(() => {
        this.flushFileLogs();
      }, 250);
    }
  }
  
  flushFileLogs() {
    this.fileLogTimer = null;
    if (!this.fileLoggingEnabled || this.fileLogQueue.length === 0) {
      this.fileLogQueue = [];
      return;
    }
    
    const batch = this.fileLogQueue.splice(0, Math.min(this.fileLogQueue.length, 100));
    
    try {
      fetch('/__debug-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(batch),
        keepalive: true
      }).catch(() => {
        // Silencioso: si el servidor de desarrollo no está disponible, no romper la app
      });
    } catch (error) {
      // Silencioso
    }
    
    // Si quedaron logs en cola, enviar en el siguiente ciclo
    if (this.fileLoggingEnabled && this.fileLogQueue.length > 0 && !this.fileLogTimer) {
      this.fileLogTimer = setTimeout(() => this.flushFileLogs(), 250);
    }
  }
  
  loadConfig() {
    try {
      const saved = localStorage.getItem('pladen_logger_config');
      if (saved) {
        const config = JSON.parse(saved);
        if (config.level !== undefined) this.currentLevel = config.level;
        this.modules = new Set(config.modules || []);
      }
    } catch (error) {
      console.warn('Error al cargar configuración de logging:', error);
    }
  }
  
  saveConfig() {
    try {
      localStorage.setItem('pladen_logger_config', JSON.stringify({
        level: this.currentLevel,
        modules: Array.from(this.modules)
      }));
    } catch (error) {
      console.error('Error al guardar configuración de logging:', error);
    }
  }
  
  formatMessage(level, module, message, data = null) {
    return {
      timestamp: new Date().toISOString(),
      level,
      module,
      message: typeof message === 'string' ? message : String(message),
      data: this.serializeData(data),
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    };
  }
  
  serializeData(data) {
    if (data === null || data === undefined) return null;
    if (data instanceof Error) {
      return { name: data.name, message: data.message, stack: data.stack };
    }
    try {
      return JSON.parse(JSON.stringify(data));
    } catch (error) {
      return String(data);
    }
  }
  
  saveLog(logEntry) {
    this.logs.push(logEntry);
    if (this.logs.length > this.maxLogs) {
      this.logs.shift();
    }
    
    this.queueFileLog(logEntry);
    
    try {
      const stored = this.logs.slice(-this.maxStoredLogs);
      localStorage.setItem('pladen_logs', JSON.stringify(stored));
    } catch (error) {
      // Si el almacenamiento está lleno, descartar los más antiguos
      this.logs = this.logs.slice(-50);
      try {
        localStorage.setItem('pladen_logs', JSON.stringify(this.logs));
      } catch (e) {
        console.error('No se pudieron guardar los logs:', e);
      }
    }
  }
  
  log(level, module, message, data = null) {
    const levelValue = this.levels[level];
    if (levelValue === undefined) return;
    if (levelValue < this.currentLevel) return;
    if (this.modules.size > 0 && !this.modules.has(module)) return;
    
    const logEntry = this.formatMessage(level, module, message, data);
    this.saveLog(logEntry);
    this.consoleLog(logEntry);
    
    if (window.loggerUI && window.loggerUI.update) {
      window.loggerUI.update(logEntry);
    }
  }
  
  consoleLog(logEntry) {
    const { level, module, message, data } = logEntry;
    const styles = {
      DEBUG: 'color: gray',
      INFO: 'color: blue',
      WARN: 'color: orange',
      ERROR: 'color: red'
    };
    
    if (level === 'ERROR') {
      console.error(`[${level}] [${module}]`, message, data || '');
    } else if (level === 'WARN') {
      console.warn(`[${level}] [${module}]`, message, data || '');
    } else {
      console.log(`%c[${level}] [${module}]`, styles[level], message, data || '');
    }
  }
  
  debug(module, message, data) { this.log('DEBUG', module, message, data); }
  info(module, message, data) { this.log('INFO', module, message, data); }
  warn(module, message, data) { this.log('WARN', module, message, data); }
  error(module, message, data) { this.log('ERROR', module, message, data); }
  
  setLevel(level) {
    if (this.levels[level] !== undefined) {
      this.currentLevel = this.levels[level];
      this.saveConfig();
      this.info('Logger', `Nivel de logging cambiado a ${level}`);
    }
  }
  
  addModule(module) {
    this.modules.add(module);
    this.saveConfig();
  }
  
  removeModule(module) {
    this.modules.delete(module);
    this.saveConfig();
  }
  
  clearLogs() {
    this.logs = [];
    try {
      localStorage.removeItem('pladen_logs');
    } catch (error) {
      console.error('Error al limpiar logs:', error);
    }
  }
  
  exportLogs() {
    const dataStr = JSON.stringify(this.logs, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pladen-logs-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }
  
  getLogs(filter = {}) {
    let filteredLogs = [...this.logs];
    
    if (filter.level) {
      filteredLogs = filteredLogs.filter(log => log.level === filter.level);
    }
    if (filter.module) {
      const term = filter.module.toLowerCase();
      filteredLogs = filteredLogs.filter(log => log.module.toLowerCase().includes(term));
    }
    if (filter.from) {
      filteredLogs = filteredLogs.filter(log => new Date(log.timestamp) >= filter.from);
    }
    if (filter.to) {
      filteredLogs = filteredLogs.filter(log => new Date(log.timestamp) <= filter.to);
    }
    
    return filteredLogs;
  }
}

const logger = new Logger();
window.logger = logger;
