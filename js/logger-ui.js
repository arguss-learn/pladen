// Panel de logs de depuración para PLADEN

class LoggerUI {
  constructor() {
    this.isVisible = false;
    this.entries = [];
    this.maxRendered = 300;
    this.build();
  }
  
  build() {
    // Botón flotante para abrir/cerrar logs
    this.fab = document.createElement('button');
    this.fab.id = 'loggerFab';
    this.fab.className = 'logger-fab';
    this.fab.title = 'Ver logs de depuración';
    this.fab.textContent = '🐞';
    document.body.appendChild(this.fab);
    
    // Panel de logs
    this.container = document.createElement('div');
    this.container.className = 'logger-ui';
    this.container.innerHTML = `
      <div class="logger-header">
        <h3>Logs de depuración</h3>
        <div class="logger-controls">
          <button id="loggerClear" title="Limpiar logs">🗑️</button>
          <button id="loggerExport" title="Exportar logs">💾</button>
          <button id="loggerClose" title="Cerrar">✕</button>
        </div>
      </div>
      <div class="logger-content">
        <div class="logger-filters">
          <select id="loggerLevelFilter">
            <option value="">Todos los niveles</option>
            <option value="DEBUG">DEBUG</option>
            <option value="INFO">INFO</option>
            <option value="WARN">WARN</option>
            <option value="ERROR">ERROR</option>
          </select>
          <input type="text" id="loggerModuleFilter" placeholder="Filtrar por módulo">
        </div>
        <div class="logger-logs" id="loggerLogsContainer"></div>
      </div>
    `;
    document.body.appendChild(this.container);
    
    this.logsContainer = this.container.querySelector('#loggerLogsContainer');
    this.levelFilter = this.container.querySelector('#loggerLevelFilter');
    this.moduleFilter = this.container.querySelector('#loggerModuleFilter');
    
    this.fab.addEventListener('click', () => this.toggle());
    this.container.querySelector('#loggerClose').addEventListener('click', () => this.hide());
    this.container.querySelector('#loggerClear').addEventListener('click', () => {
      logger.clearLogs();
      this.render();
    });
    this.container.querySelector('#loggerExport').addEventListener('click', () => logger.exportLogs());
    this.levelFilter.addEventListener('change', () => this.render());
    this.moduleFilter.addEventListener('input', () => this.render());
    
    this.render();
  }
  
  toggle() {
    if (this.isVisible) this.hide();
    else this.show();
  }
  
  show() {
    this.isVisible = true;
    this.container.classList.add('visible');
    this.render();
  }
  
  hide() {
    this.isVisible = false;
    this.container.classList.remove('visible');
  }
  
  update() {
    if (!this.isVisible) return;
    this.render();
  }
  
  render() {
    const logs = logger.getLogs({
      level: this.levelFilter.value || undefined,
      module: this.moduleFilter.value || undefined
    });
    
    const visibleLogs = logs.slice(-this.maxRendered);
    this.logsContainer.innerHTML = '';
    
    if (visibleLogs.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'logger-empty';
      empty.textContent = 'Sin logs para mostrar';
      this.logsContainer.appendChild(empty);
      return;
    }
    
    visibleLogs.forEach(log => {
      const entry = document.createElement('div');
      entry.className = `log-entry ${log.level.toLowerCase()}`;
      
      const time = document.createElement('span');
      time.className = 'log-time';
      time.textContent = new Date(log.timestamp).toLocaleTimeString();
      
      const level = document.createElement('span');
      level.className = 'log-level';
      level.textContent = log.level;
      
      const module = document.createElement('span');
      module.className = 'log-module';
      module.textContent = `[${log.module}]`;
      
      const message = document.createElement('span');
      message.className = 'log-message';
      message.textContent = log.message;
      
      entry.appendChild(time);
      entry.appendChild(level);
      entry.appendChild(module);
      entry.appendChild(message);
      
      if (log.data !== null && log.data !== undefined) {
        const pre = document.createElement('pre');
        pre.className = 'log-data';
        try {
          pre.textContent = JSON.stringify(log.data, null, 2);
        } catch (error) {
          pre.textContent = String(log.data);
        }
        entry.appendChild(pre);
      }
      
      this.logsContainer.appendChild(entry);
    });
    
    this.logsContainer.scrollTop = this.logsContainer.scrollHeight;
  }
}

window.loggerUI = new LoggerUI();
