// Aplicación principal PLADEN

const APP_VERSION = '1.1.0';

class PLADENApp {
  constructor() {
    this.isRunning = false;
    this.serviceStateKey = 'pladen_service_running';
    this.init();
  }

  async init() {
    try {
      logger.info('App', 'Iniciando PLADEN');
      
      // Configurar eventos primero para que la UI responda aunque falle un servicio
      this.setupEventListeners();
      logger.debug('App', 'Event listeners configurados');
      
      // Inicializar servicios
      await this.initializeServices();
      logger.debug('App', 'Servicios inicializados');
      
      // Cargar estado guardado de batería
      await this.loadBatteryState();
      logger.debug('App', 'Estado de batería cargado');
      
      // Restaurar estado activado del servicio tras recargar la página
      await this.restoreServiceState();
      
      // Verificar conexión a internet
      this.checkConnection();
      
      // Configurar actualizaciones periódicas
      this.setupPeriodicUpdates();
      
      logger.info('App', 'PLADEN inicializado correctamente');
    } catch (error) {
      logger.error('App', 'Error al inicializar PLADEN', error);
      PLADEN.showAlert('Error al inicializar la aplicación', 'error');
    }
  }

  // Guardar si el servicio está activado
  saveServiceState() {
    try {
      localStorage.setItem(this.serviceStateKey, this.isRunning ? 'true' : 'false');
    } catch (error) {
      logger.warn('App', 'No se pudo guardar el estado del servicio', error);
    }
  }

  // Restaurar servicio si estaba activado antes de recargar
  async restoreServiceState() {
    try {
      const saved = localStorage.getItem(this.serviceStateKey);
      if (saved !== 'true') return;
      
      weatherService.resetFirstUpdate();
      await weatherService.start();
      this.isRunning = true;
      this.updateToggleButton();
      
      logger.info('App', 'Servicio meteorológico restaurado como activado');
    } catch (error) {
      logger.error('App', 'Error al restaurar el estado del servicio', error);
    }
  }

  // Actualizar apariencia del botón de servicio
  updateToggleButton() {
    const toggleBtn = document.getElementById('toggleService');
    if (!toggleBtn) return;
    const btnText = toggleBtn.querySelector('.btn-text');
    const btnIcon = toggleBtn.querySelector('.btn-icon');
    
    if (this.isRunning) {
      toggleBtn.classList.add('active');
      btnText.textContent = 'Detener servicio';
      btnIcon.textContent = '⏸';
    } else {
      toggleBtn.classList.remove('active');
      btnText.textContent = 'Iniciar servicio';
      btnIcon.textContent = '▶';
    }
  }

  // Cargar estado guardado de batería
  async loadBatteryState() {
    if (window.solarService) {
      const loaded = await window.solarService.loadBatteryState();
      if (loaded) {
        PLADEN.showAlert('Estado de batería cargado desde sesión anterior', 'info');
      }
    }
  }

  async initializeServices() {
    // Inicializar servicios
    await dbManager.init();
    await weatherService.init();
    await solarService.init();
    
    // Cargar configuración guardada
    await this.loadConfiguration();
  }

  setupEventListeners() {
    // Botón de toggle de servicio
    const toggleBtn = document.getElementById('toggleService');
    toggleBtn.addEventListener('click', () => this.toggleService());
    
    // Botón de ubicación
    const locationBtn = document.getElementById('locationBtn');
    locationBtn.addEventListener('click', () => this.showLocationModal());
    
    // Controles de configuración FV (brújula, inclinación, cantidad)
    this.setupPvConfigControls();
    
    // Autoguardado de batería y límite de potencia
    const batteryCapacityEl = document.getElementById('batteryCapacity');
    if (batteryCapacityEl) {
      batteryCapacityEl.addEventListener('input', () => this.scheduleAutoSave());
    }
    const panelPowerEl = document.getElementById('panelPower');
    if (panelPowerEl) {
      panelPowerEl.addEventListener('input', () => {
        this.updatePvPreview();
        this.persistPvConfig();
      });
    }
    const powerLimitEl = document.getElementById('powerLimit');
    if (powerLimitEl) powerLimitEl.addEventListener('input', () => this.scheduleAutoSave());
    
    // Selector de vista del gráfico
    document.querySelectorAll('.chart-view-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if (window.solarService && window.solarService.setChartView) {
          window.solarService.setChartView(btn.dataset.view);
        }
      });
    });
    
    // Pestañas de pronóstico
    const tabBtns = document.querySelectorAll('.tab-btn');
    tabBtns.forEach(btn => {
      btn.addEventListener('click', (e) => this.switchTab(e.target.dataset.tab));
    });
    
    // Modal de ubicación
    const locationModal = document.getElementById('locationModal');
    const closeModalBtns = locationModal.querySelectorAll('.close-modal');
    closeModalBtns.forEach(btn => {
      btn.addEventListener('click', () => this.closeModal(locationModal));
    });
    
    // Menú principal y Acerca de
    this.setupMenu();
    
    // Botón de confirmar ubicación
    const confirmLocationBtn = document.getElementById('confirmLocation');
    confirmLocationBtn.addEventListener('click', () => this.confirmLocation());
    
    // Botón de cerrar modal de API keys
    const apiKeyModal = document.getElementById('apiKeyModal');
    const apiKeyCloseBtn = apiKeyModal.querySelector('.close-modal');
    if (apiKeyCloseBtn) {
      apiKeyCloseBtn.addEventListener('click', closeApiKeyModal);
    }
    
    // Eventos de batería
    const batteryLevel = document.getElementById('batteryLevel');
    const batteryLevelInput = document.getElementById('batteryLevelInput');
    
    batteryLevel.addEventListener('input', (e) => {
      const value = parseFloat(e.target.value);
      if (!isNaN(value)) {
        solarService.setBatteryLevel(value);
        batteryLevelInput.value = value;
      }
    });
    
    batteryLevelInput.addEventListener('input', (e) => {
      const value = parseFloat(e.target.value);
      if (!isNaN(value)) {
        solarService.setBatteryLevel(value);
        batteryLevel.value = value;
      }
    });
    
    // Eventos de conexión
    window.addEventListener('online', () => this.handleOnline());
    window.addEventListener('offline', () => this.handleOffline());
    
    // Eventos de API keys
    document.addEventListener('DOMContentLoaded', () => this.checkApiKeys());
  }

  setupPeriodicUpdates() {
    // Verificar conexión cada 30 segundos
    setInterval(() => this.checkConnection(), 30000);
    
    // Limpiar datos antiguos cada 24 horas
    setInterval(() => this.cleanOldData(), 24 * 60 * 60 * 1000);
    
    // Actualizar marcador horario cada minuto
    setInterval(() => {
      if (window.solarService && window.solarService.updateTimeMarker) {
        window.solarService.updateTimeMarker();
      }
    }, 60000);
  }

  toggleService() {
    if (this.isRunning) {
      // Detener servicio
      weatherService.stop();
      this.isRunning = false;
      this.updateToggleButton();
      this.saveServiceState();
      
      logger.info('App', 'Servicio detenido por el usuario');
      PLADEN.showAlert('Servicio detenido', 'info');
    } else {
      // Iniciar servicio
      // Reiniciar indicador de primera actualización antes de arrancar
      weatherService.resetFirstUpdate();
      weatherService.start();
      this.isRunning = true;
      this.updateToggleButton();
      this.saveServiceState();
      
      logger.info('App', 'Servicio iniciado por el usuario');
      PLADEN.showAlert('Servicio iniciado', 'info');
    }
  }

  showLocationModal() {
    const modal = document.getElementById('locationModal');
    modal.classList.add('active');
    
    // Inicializar mapa (simulado)
    this.initializeMap();
  }

  closeModal(modal) {
    modal.classList.remove('active');
  }

  // Configurar menú lateral y modal Acerca de
  setupMenu() {
    const menuBtn = document.getElementById('menuBtn');
    const appMenu = document.getElementById('appMenu');
    const menuOverlay = document.getElementById('menuOverlay');
    const closeMenuBtn = document.getElementById('closeMenu');
    const aboutBtn = document.getElementById('aboutBtn');
    const aboutModal = document.getElementById('aboutModal');
    if (!menuBtn || !appMenu || !menuOverlay) return;

    const versionEl = document.getElementById('appVersion');
    if (versionEl) versionEl.textContent = APP_VERSION;

    const getMenuFocusables = () => Array.from(
      appMenu.querySelectorAll('a[href], button:not([disabled])')
    );

    this.openMenu = () => {
      appMenu.hidden = false;
      menuOverlay.hidden = false;
      menuBtn.setAttribute('aria-expanded', 'true');
      document.body.classList.add('menu-open');
      const focusables = getMenuFocusables();
      if (closeMenuBtn) closeMenuBtn.focus();
      else if (focusables.length) focusables[0].focus();
    };

    this.closeMenu = (restoreFocus = true) => {
      if (appMenu.hidden) return;
      appMenu.hidden = true;
      menuOverlay.hidden = true;
      menuBtn.setAttribute('aria-expanded', 'false');
      document.body.classList.remove('menu-open');
      if (restoreFocus) menuBtn.focus();
    };

    const openAbout = () => {
      this.closeMenu(false);
      if (!aboutModal) return;
      aboutModal.classList.add('active');
      const closeBtn = aboutModal.querySelector('[data-close-about]');
      if (closeBtn) closeBtn.focus();
    };

    const closeAbout = () => {
      if (!aboutModal) return;
      aboutModal.classList.remove('active');
      menuBtn.focus();
    };

    menuBtn.addEventListener('click', () => {
      if (appMenu.hidden) this.openMenu();
      else this.closeMenu();
    });
    menuOverlay.addEventListener('click', () => this.closeMenu());
    if (closeMenuBtn) {
      closeMenuBtn.addEventListener('click', () => this.closeMenu());
    }
    aboutBtn.addEventListener('click', openAbout);
    if (aboutModal) {
      const closeAboutBtn = aboutModal.querySelector('[data-close-about]');
      if (closeAboutBtn) closeAboutBtn.addEventListener('click', closeAbout);
      aboutModal.addEventListener('click', (event) => {
        if (event.target === aboutModal) closeAbout();
      });
    }

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (!appMenu.hidden) {
          this.closeMenu();
          event.preventDefault();
          return;
        }
        if (aboutModal && aboutModal.classList.contains('active')) {
          closeAbout();
          event.preventDefault();
        }
        return;
      }
      // Mantener el foco dentro del menú abierto con Tab
      if (event.key === 'Tab' && !appMenu.hidden) {
        const focusables = getMenuFocusables();
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          last.focus();
          event.preventDefault();
        } else if (!event.shiftKey && document.activeElement === last) {
          first.focus();
          event.preventDefault();
        }
      }
    });
  }

  // Obtener coordenadas GPS si están disponibles y dentro de Cuba
  async getGPSCoordinates() {
    if (!navigator.geolocation) {
      return null;
    }
    
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const lat = position.coords.latitude;
          const lon = position.coords.longitude;
          
          // Verificar que el GPS esté en Cuba (límites aproximados)
          if (lat >= 19.8 && lat <= 23.3 && lon >= -85.0 && lon <= -74.0) {
            resolve({ lat, lon });
          } else {
            resolve(null);
          }
        },
        () => resolve(null),
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 60000
        }
      );
    });
  }

  // Generar coordenada aleatoria dentro de Cuba
  getRandomCubaCoordinates() {
    const minLat = 19.8;
    const maxLat = 23.2;
    const minLon = -84.9;
    const maxLon = -74.2;
    
    return {
      lat: parseFloat((minLat + Math.random() * (maxLat - minLat)).toFixed(4)),
      lon: parseFloat((minLon + Math.random() * (maxLon - minLon)).toFixed(4))
    };
  }

  // Colocar o mover el marcador en el mapa
  setMapMarker(lat, lon) {
    if (!this.map) return;
    
    if (this.locationMarker) {
      this.map.removeLayer(this.locationMarker);
    }
    
    this.locationMarker = L.marker([lat, lon]).addTo(this.map);
  }

  // Actualizar coordenadas mostradas en el modal
  updateSelectedCoords(lat, lon, source = null) {
    const latStr = lat.toFixed(4);
    const lonStr = lon.toFixed(4);
    
    const mapLat = document.getElementById('mapLat');
    const mapLon = document.getElementById('mapLon');
    if (mapLat) mapLat.textContent = latStr;
    if (mapLon) mapLon.textContent = lonStr;
    
    document.getElementById('selectedLat').textContent = latStr;
    document.getElementById('selectedLon').textContent = lonStr;
    
    if (source) {
      PLADEN.showAlert(`Ubicación inicial: ${source}`, 'info');
    }
  }

  async initializeMap() {
    const mapContainer = document.getElementById('mapContainer');
    
    // Destruir mapa anterior si existe
    if (this.map) {
      this.map.remove();
      this.map = null;
      this.locationMarker = null;
    }
    
    if (typeof L === 'undefined') {
      logger.error('Location', 'Leaflet no está cargado');
      mapContainer.innerHTML = '<p style="padding:16px;">No se pudo cargar el mapa. Verifique su conexión.</p>';
      return;
    }
    
    mapContainer.innerHTML = '<p style="padding:16px;">Cargando mapa...</p>';
    
    // Priorizar ubicación guardada para conservarla tras recargar
    let coords = null;
    let source = '';
    const saved = weatherService.currentLocation;
    if (saved && Number.isFinite(Number(saved.lat)) && Number.isFinite(Number(saved.lon))) {
      coords = { lat: Number(saved.lat), lon: Number(saved.lon) };
      source = 'ubicación guardada';
      logger.info('Location', 'Usando ubicación guardada', coords);
    }
    
    // Si no hay ubicación guardada, intentar GPS
    if (!coords) {
      coords = await this.getGPSCoordinates();
      source = 'GPS del dispositivo';
    }
    
    if (!coords) {
      coords = this.getRandomCubaCoordinates();
      source = 'coordenada aleatoria en Cuba';
      logger.info('Location', 'GPS no disponible o fuera de Cuba; usando coordenada aleatoria', coords);
    } else if (source === 'GPS del dispositivo') {
      logger.info('Location', 'Coordenada GPS obtenida', coords);
    }
    
    // El usuario pudo cerrar el modal mientras se obtenía el GPS
    if (!document.getElementById('locationModal').classList.contains('active')) {
      return;
    }
    
    mapContainer.innerHTML = '';
    
    this.map = L.map(mapContainer).setView([coords.lat, coords.lon], 8);
    
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors'
    }).addTo(this.map);
    
    this.setMapMarker(coords.lat, coords.lon);
    this.updateSelectedCoords(coords.lat, coords.lon, source);
    
    // Seleccionar ubicación con clic en el mapa
    this.map.on('click', (e) => {
      const lat = e.latlng.lat;
      const lon = e.latlng.lng;
      this.setMapMarker(lat, lon);
      this.updateSelectedCoords(lat, lon);
    });
  }

  async confirmLocation() {
    const lat = parseFloat(document.getElementById('selectedLat').textContent);
    const lon = parseFloat(document.getElementById('selectedLon').textContent);
    if (isNaN(lat) || isNaN(lon)) {
      PLADEN.showAlert('Seleccione una ubicación válida', 'warning');
      return;
    }
    const name = `Ubicación ${lat.toFixed(2)}, ${lon.toFixed(2)}`;
    
    await weatherService.setLocation(lat, lon, name);
    this.closeModal(document.getElementById('locationModal'));
    logger.info('Location', 'Ubicación confirmada', { lat, lon, name });
    PLADEN.showAlert('Ubicación actualizada', 'info');
  }

  // Configurar controles de orientación/inclinación FV
  setupPvConfigControls() {
    const compass = document.getElementById('pvCompass');
    const azimuthInput = document.getElementById('panelAzimuth');
    const tiltInput = document.getElementById('panelTilt');
    const tiltRange = document.getElementById('panelTiltRange');
    const quantityInput = document.getElementById('panelQuantity');
    const panelPowerInput = document.getElementById('panelPower');
    if (!compass || !azimuthInput || !tiltInput || !tiltRange) return;
    
    this._pvTilt = 20;
    this._pvAzimuth = 180;
    this._tiltFromRange = false;
    
    const setAzimuth = (value) => {
      let deg = Number(value);
      if (!Number.isFinite(deg)) return;
      deg = ((deg % 360) + 360) % 360;
      this._pvAzimuth = deg;
      azimuthInput.value = Math.round(deg);
      this.updatePvPreview();
      this.persistPvConfig();
    };
    
    const setTilt = (value) => {
      let deg = Number(value);
      if (!Number.isFinite(deg)) return;
      deg = Math.max(0, Math.min(90, deg));
      this._pvTilt = deg;
      tiltInput.value = Math.round(deg);
      tiltRange.value = Math.round(deg);
      this.updatePvPreview();
      this.persistPvConfig();
    };
    
    let dragging = false;
    const updateFromPointer = (event) => {
      const rect = compass.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = event.clientX - cx;
      const dy = event.clientY - cy;
      let deg = Math.atan2(dx, -dy) * 180 / Math.PI;
      if (deg < 0) deg += 360;
      setAzimuth(Math.round(deg) % 360);
    };
    
    compass.addEventListener('pointerdown', (event) => {
      dragging = true;
      if (compass.setPointerCapture) {
        try { compass.setPointerCapture(event.pointerId); } catch (error) {}
      }
      updateFromPointer(event);
      event.preventDefault();
    });
    compass.addEventListener('pointermove', (event) => {
      if (dragging) updateFromPointer(event);
    });
    const stopDragging = () => { dragging = false; };
    compass.addEventListener('pointerup', stopDragging);
    compass.addEventListener('pointercancel', stopDragging);
    
    compass.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
        setAzimuth(this._pvAzimuth + 5);
        event.preventDefault();
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
        setAzimuth(this._pvAzimuth - 5);
        event.preventDefault();
      }
    });
    
    azimuthInput.addEventListener('input', () => setAzimuth(azimuthInput.value));
    tiltInput.addEventListener('input', () => setTilt(tiltInput.value));
    tiltRange.addEventListener('input', () => setTilt(tiltRange.value));
    if (quantityInput) {
      quantityInput.addEventListener('input', () => {
        this.updatePvPreview();
        this.persistPvConfig();
      });
    }
    if (panelPowerInput) {
      panelPowerInput.addEventListener('change', () => {
        this.updatePvPreview();
        this.persistPvConfig();
      });
    }
    const factorInput = document.getElementById('performanceFactor');
    if (factorInput) factorInput.addEventListener('input', () => this.persistPvConfig());
  }

  // Persistir configuración FV automáticamente al cambiar controles
  persistPvConfig() {
    if (!window.solarService || !SolarComponents) return;
    const panelPowerInput = document.getElementById('panelPower');
    const quantityInput = document.getElementById('panelQuantity');
    const factorInput = document.getElementById('performanceFactor');
    const current = solarService.systemConfig || {};
    const currentPv = current.pv || SolarService.defaultPvConfig();
    const defaultPanel = SolarService.defaultPanel();
    const existingPanel = current.panel || defaultPanel;
    
    let panelPowerNum = parseFloat(panelPowerInput && panelPowerInput.value);
    if (!Number.isFinite(panelPowerNum) || panelPowerNum <= 0) {
      panelPowerNum = Number(existingPanel.power) || defaultPanel.power;
    }
    const panelPower = Math.max(10, Math.min(2000, panelPowerNum));
    const panelId = 'custom-panel';
    const panel = {
      ...defaultPanel,
      ...existingPanel,
      id: panelId,
      name: `Panel ${panelPower}W`,
      power: panelPower
    };
    
    const quantity = Math.max(1, Math.min(100, parseInt(quantityInput && quantityInput.value, 10) || 1));
    const factorNum = parseFloat(factorInput && factorInput.value);
    const performanceFactor = Number.isFinite(factorNum) ? Math.max(0.1, Math.min(1, factorNum)) : 0.82;
    const tiltDeg = Math.max(0, Math.min(90, Number(this._pvTilt ?? 20)));
    const azimuthDeg = ((Number(this._pvAzimuth ?? 180) % 360) + 360) % 360;
    
    const config = {
      ...current,
      panel,
      pv: {
        ...currentPv,
        panelId,
        quantity,
        tiltDeg,
        azimuthDeg,
        performanceFactor
      }
    };
    solarService.systemConfig = solarService.normalizeSystemConfig(config);
    
    // Respaldo inmediato en localStorage (sobrevive recargas antes de IndexedDB)
    try {
      localStorage.setItem('pladen_pv_config', JSON.stringify(solarService.systemConfig.pv));
    } catch (error) {
      // Ignorar si localStorage no está disponible
    }
    
    // Recalcular de inmediato con los datos meteorológicos ya cargados,
    // para que gráfico e indicadores reflejen el cambio sin esperar a la red
    if (window.solarService && solarService.lastWeatherData && solarService.updateMainChart) {
      solarService.updateMainChart(solarService.lastWeatherData, { force: true });
    }
    
    // Autoguardado en IndexedDB y recálculo (con retardo para no saturar)
    this.scheduleAutoSave();
  }

  // Programar autoguardado de la configuración del sistema
  scheduleAutoSave() {
    clearTimeout(this._autoSaveTimer);
    this._autoSaveTimer = setTimeout(() => {
      this.saveConfiguration({ silent: true });
    }, 250);
  }

  // Recalcular datos meteorológicos tras cambios de configuración (con retardo)
  scheduleWeatherRefresh() {
    if (!window.weatherService || !weatherService.invalidateCache) return;
    weatherService.invalidateCache();
    clearTimeout(this._weatherRefreshTimer);
    this._weatherRefreshTimer = setTimeout(async () => {
      if (!weatherService.currentLocation) return;
      try {
        await weatherService.updateWeatherData();
      } catch (error) {
        logger.warn('Config', 'No se pudieron recalcular datos tras cambiar configuración', error);
      }
    }, 600);
  }

  // Nombre cardinal en español a partir del azimut (0=N, 90=E, 180=S, 270=O)
  getCardinalName(deg) {
    const names = ['N (Norte)', 'NE (Noreste)', 'E (Este)', 'SE (Sureste)', 'S (Sur)', 'SO (Suroeste)', 'O (Oeste)', 'NO (Noroeste)'];
    const normalized = ((Number(deg) % 360) + 360) % 360;
    return names[Math.round(normalized / 45) % 8];
  }

  // Actualizar vista previa de potencia instalada y brújula
  updatePvPreview() {
    const panelPowerInput = document.getElementById('panelPower');
    const quantityInput = document.getElementById('panelQuantity');
    const installedEl = document.getElementById('installedPower');
    const compassNeedle = document.getElementById('compassNeedle');
    const compass = document.getElementById('pvCompass');
    const cardinalEl = document.getElementById('azimuthCardinal');
    const tiltLabel = document.getElementById('tiltLabel');
    
    const fallbackPanel = (window.solarService && solarService.systemConfig && solarService.systemConfig.panel) || SolarService.defaultPanel();
    let panelPower = parseFloat(panelPowerInput && panelPowerInput.value);
    if (!Number.isFinite(panelPower) || panelPower <= 0) {
      panelPower = Number(fallbackPanel.power) || SolarService.defaultPanel().power;
    }
    panelPower = Math.max(10, Math.min(2000, panelPower));
    const quantity = Math.max(1, parseInt(quantityInput && quantityInput.value, 10) || 1);
    const totalPower = panelPower * quantity;
    if (installedEl) {
      installedEl.textContent = `${totalPower.toFixed(0)} Wp`;
    }
    
    const azimuth = ((Number(this._pvAzimuth ?? 180) % 360) + 360) % 360;
    if (compassNeedle) {
      // Usar transform CSS (con transform-box: view-box) para que la aguja rote
      // correctamente en todos los navegadores; el atributo SVG rotate() con 3
      // argumentos no es válido como propiedad CSS en SVG2.
      compassNeedle.style.transform = `rotate(${azimuth}deg)`;
      compassNeedle.style.transformOrigin = '100px 100px';
      // Respaldo por atributo para navegadores sin transform-box
      compassNeedle.setAttribute('transform', `rotate(${azimuth} 100 100)`);
    }
    if (compass) {
      compass.setAttribute('aria-valuenow', String(Math.round(azimuth)));
    }
    if (cardinalEl) {
      cardinalEl.textContent = this.getCardinalName(azimuth);
    }
    const tilt = Math.max(0, Math.min(90, Number(this._pvTilt ?? 20)));
    if (tiltLabel) {
      tiltLabel.textContent = `${Math.round(tilt)}° respecto a horizontal`;
    }
  }

  async saveConfiguration(options = {}) {
    const silent = !!(options && options.silent);
    try {
      // Obtener valores del formulario
      const panelPowerRaw = document.getElementById('panelPower')?.value;
      const batteryCapacityRaw = document.getElementById('batteryCapacity')?.value;
      const powerLimitEl = document.getElementById('powerLimit');
      const powerLimit = powerLimitEl ? powerLimitEl.value : '0';
      const quantityRaw = document.getElementById('panelQuantity')?.value;
      const azimuthRaw = document.getElementById('panelAzimuth')?.value;
      const tiltRaw = document.getElementById('panelTilt')?.value;
      const factorRaw = document.getElementById('performanceFactor')?.value;
      
      // Configurar sistema
      const config = { ...solarService.systemConfig };
      const currentPv = config.pv || SolarService.defaultPvConfig();
      const defaultPanel = SolarService.defaultPanel();
      const existingPanel = config.panel || defaultPanel;
      
      // Panel: potencia en W introducida directamente por el usuario
      let panelPowerNum = parseFloat(panelPowerRaw);
      if (!Number.isFinite(panelPowerNum) || panelPowerNum <= 0) {
        panelPowerNum = Number(existingPanel.power) || defaultPanel.power;
      }
      const panelPower = Math.max(10, Math.min(2000, panelPowerNum));
      const panelId = 'custom-panel';
      config.panel = {
        ...defaultPanel,
        ...existingPanel,
        id: panelId,
        name: `Panel ${panelPower}W`,
        power: panelPower
      };
      
      // Nueva configuración FV (persistente)
      const quantity = Math.max(1, Math.min(100, parseInt(quantityRaw, 10) || 1));
      const tilt = Math.max(0, Math.min(90, Number.isFinite(parseFloat(tiltRaw)) ? parseFloat(tiltRaw) : 20));
      const azimuthNumber = Number.isFinite(parseFloat(azimuthRaw)) ? parseFloat(azimuthRaw) : 180;
      const azimuth = ((azimuthNumber % 360) + 360) % 360;
      const factorNum = parseFloat(factorRaw);
      const performanceFactor = Number.isFinite(factorNum) ? Math.max(0.1, Math.min(1, factorNum)) : 0.82;
      config.pv = {
        ...currentPv,
        panelId,
        quantity,
        tiltDeg: tilt,
        azimuthDeg: azimuth,
        performanceFactor
      };
      
      // Batería: capacidad en kWh introducida directamente por el usuario
      const defaultBattery = SolarService.defaultBattery();
      let capacityNum = parseFloat(batteryCapacityRaw);
      if (!Number.isFinite(capacityNum) || capacityNum <= 0) {
        capacityNum = Number(config.battery && config.battery.capacity) || defaultBattery.capacity;
      }
      const capacity = Math.max(0.1, Math.min(100, capacityNum));
      const batteryId = Math.abs(capacity - defaultBattery.capacity) < 0.0005
        ? defaultBattery.id
        : 'custom-battery';
      const prevCharge = Number(config.battery && config.battery.currentCharge) || 0;
      config.battery = {
        ...defaultBattery,
        id: batteryId,
        name: batteryId === defaultBattery.id ? defaultBattery.name : `Batería ${capacity} kWh`,
        capacity,
        currentCharge: Math.min(prevCharge, capacity),
        maxChargeRate: Math.min(5, Math.max(0.5, capacity * 0.5)),
        maxDischargeRate: Math.min(3, Math.max(0.3, capacity * 0.4))
      };
      if (solarService.batteryLevel > 0) {
        config.battery.currentCharge = (solarService.batteryLevel / 100) * capacity;
      }
      
      const limitNum = parseInt(powerLimit, 10);
      config.powerLimit = {
        enabled: true,
        maxInput: Number.isFinite(limitNum) ? Math.max(0, limitNum) : 0
      };
      
      // Guardar configuración
      await solarService.saveSystemConfig(config, { silent });
      
      // Recalcular de inmediato con los datos ya cargados (batería, límite de potencia, panel)
      if (window.solarService && solarService.lastWeatherData && solarService.updateMainChart) {
        solarService.updateMainChart(solarService.lastWeatherData, { force: true });
      }
      
      // Invalidar caché meteorológica y recalcular con la nueva configuración
      if (silent) {
        this.scheduleWeatherRefresh();
      } else if (window.weatherService && weatherService.invalidateCache) {
        weatherService.invalidateCache();
        if (weatherService.currentLocation) {
          await weatherService.updateWeatherData();
        }
      }
      
      // Actualizar UI (solo en guardado manual, para no interrumpir la edición)
      if (!silent) {
        this.updateConfigurationUI(config);
        PLADEN.showAlert('Configuración guardada exitosamente', 'info');
      }
      
      logger.debug('Config', 'Configuración guardada', {
        auto: silent,
        panel: config.panel && config.panel.id,
        battery: config.battery && config.battery.id,
        powerLimit: config.powerLimit
      });
    } catch (error) {
      logger.error('Config', 'Error al guardar configuración', error);
      if (!silent) PLADEN.showAlert('Error al guardar configuración', 'error');
    }
  }

  updateConfigurationUI(config) {
    // Actualizar formulario: panel (W) y batería (kWh)
    if (config.panel && config.panel.power !== undefined) {
      const panelPowerInput = document.getElementById('panelPower');
      const power = Number(config.panel.power);
      if (panelPowerInput && Number.isFinite(power) && power > 0) {
        panelPowerInput.value = Math.round(power);
      }
    }
    if (config.battery && config.battery.capacity !== undefined) {
      const capacityEl = document.getElementById('batteryCapacity');
      const capacity = Number(config.battery.capacity);
      if (capacityEl && Number.isFinite(capacity) && capacity > 0) {
        capacityEl.value = capacity;
      }
    }
    if (config.powerLimit) {
      const powerLimitEl = document.getElementById('powerLimit');
      if (powerLimitEl) powerLimitEl.value = config.powerLimit.maxInput || 0;
    }
    
    // Actualizar configuración FV (cantidad, brújula, inclinación, rendimiento)
    const pv = config.pv || (config.panel && config.panel.id ? { panelId: config.panel.id } : null);
    if (pv) {
      const quantityEl = document.getElementById('panelQuantity');
      if (quantityEl && pv.quantity !== undefined) quantityEl.value = pv.quantity;
      const tiltEl = document.getElementById('panelTilt');
      const tiltRangeEl = document.getElementById('panelTiltRange');
      const tiltValue = Number.isFinite(Number(pv.tiltDeg)) ? Math.max(0, Math.min(90, Number(pv.tiltDeg))) : (this._pvTilt ?? 20);
      this._pvTilt = tiltValue;
      if (tiltEl) tiltEl.value = Math.round(tiltValue);
      if (tiltRangeEl) tiltRangeEl.value = Math.round(tiltValue);
      const azimuthValue = Number.isFinite(Number(pv.azimuthDeg)) ? ((Number(pv.azimuthDeg) % 360) + 360) % 360 : (this._pvAzimuth ?? 180);
      this._pvAzimuth = azimuthValue;
      const azimuthEl = document.getElementById('panelAzimuth');
      if (azimuthEl) azimuthEl.value = Math.round(azimuthValue);
      const factorEl = document.getElementById('performanceFactor');
      if (factorEl && pv.performanceFactor !== undefined) factorEl.value = pv.performanceFactor;
      if (this.updatePvPreview) this.updatePvPreview();
    }
    
    // Actualizar estado del sistema
    const status = solarService.getSystemStatus();
    logger.debug('Config', 'Estado del sistema actualizado', status);
  }

  async loadConfiguration() {
    try {
      const config = await solarService.loadSystemConfig();
      if (config) {
        this.updateConfigurationUI(config);
        logger.debug('Config', 'Configuración cargada', config);
      } else if (window.solarService && solarService.systemConfig) {
        this.updateConfigurationUI(solarService.systemConfig);
      }
    } catch (error) {
      logger.error('Config', 'Error al cargar configuración', error);
    }
  }

  switchTab(tabName) {
    // Actualizar pestañas
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.classList.remove('active');
    });
    document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');
    
    // Actualizar paneles
    document.querySelectorAll('.tab-panel').forEach(panel => {
      panel.classList.remove('active');
    });
    document.getElementById(`${tabName}-panel`).classList.add('active');
  }

  checkConnection() {
    const isConnected = PLADEN.checkInternetConnection();
    weatherService.updateConnectionStatus(isConnected);
    
    if (!isConnected) {
      PLADEN.showAlert('Sin conexión a internet', 'warning');
    }
  }

  handleOnline() {
    this.checkConnection();
    if (this.isRunning) {
      PLADEN.showAlert('Conexión restaurada', 'info');
    }
  }

  handleOffline() {
    PLADEN.showAlert('Conexión perdida', 'warning');
  }

  async checkApiKeys() {
    try {
      // Intentar obtener datos con Open-Meteo (no requiere API key)
      await weatherService.getWeatherData();
      // Si funciona, no necesitamos API key
    } catch (error) {
      // Si falla, verificar si necesitamos API key de WeatherAPI
      const weatherApiKey = await PLADEN.getApiKey('weatherapi');
      if (!weatherApiKey) {
        const modal = document.getElementById('apiKeyModal');
        modal.classList.add('active');
      }
    }
  }

  async cleanOldData() {
    try {
      await dbManager.cleanOldData();
      logger.info('App', 'Datos antiguos limpiados');
    } catch (error) {
      logger.error('App', 'Error al limpiar datos antiguos', error);
    }
  }

  // Obtener recomendaciones de uso
  getRecommendations() {
    const recommendations = [];
    
    // Obtener estado del sistema
    const status = solarService.getSystemStatus();
    
    // Recomendaciones basadas en carga de batería
    if (status.battery.percentage < 20) {
      recommendations.push({
        type: 'warning',
        message: 'Batería baja. Considerar reducir consumo.'
      });
    }
    
    if (status.battery.percentage > 90) {
      recommendations.push({
        type: 'success',
        message: 'Batería casi llena. Buen momento para usar energía.'
      });
    }
    
    // Obtener recomendaciones meteorológicas
    const weatherRecommendations = solarService.getUsageRecommendations(weatherService.currentLocation);
    recommendations.push(...weatherRecommendations);
    
    return recommendations;
  }

  // Mostrar recomendaciones
  showRecommendations() {
    const recommendations = this.getRecommendations();
    
    if (recommendations.length > 0) {
      const container = document.createElement('div');
      container.className = 'recommendations';
      
      recommendations.forEach(rec => {
        const alert = document.createElement('div');
        alert.className = `alert alert-${rec.type} fade-in`;
        alert.innerHTML = `
          <span class="alert-icon">${rec.type === 'warning' ? '⚠️' : '✅'}</span>
          <span class="alert-message">${rec.message}</span>
        `;
        container.appendChild(alert);
      });
      
      document.querySelector('.config-panel').after(container);
    }
  }
}

// Inicializar aplicación cuando el DOM esté listo
document.addEventListener('DOMContentLoaded', () => {
  window.app = new PLADENApp();
  
  // Marcar que la aplicación se ha abierto al menos una vez
  localStorage.setItem('pladenAppOpened', 'true');
});

// Registrar errores globales no controlados
window.addEventListener('error', (event) => {
  if (window.logger) {
    logger.error('Global', event.message || 'Error no controlado', {
      source: event.filename,
      line: event.lineno,
      column: event.colno,
      error: event.error
    });
  }
});

window.addEventListener('unhandledrejection', (event) => {
  if (window.logger) {
    logger.error('Global', 'Promesa rechazada sin manejar', event.reason);
  }
});

// Registrar errores globales no controlados
window.addEventListener('error', (event) => {
  if (window.logger) {
    logger.error('Global', event.message || 'Error no controlado', {
      source: event.filename,
      line: event.lineno,
      column: event.colno,
      error: event.error
    });
  }
});

window.addEventListener('unhandledrejection', (event) => {
  if (window.logger) {
    logger.error('Global', 'Promesa rechazada sin manejar', event.reason);
  }
});

// Registrar service worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .then(registration => {
        logger.info('ServiceWorker', 'Service Worker registrado', { scope: registration.scope });
      })
      .catch(error => {
        logger.error('ServiceWorker', 'Error al registrar Service Worker', error);
      });
  });
}

// Exportar aplicación para uso global
window.PLADENApp = PLADENApp;