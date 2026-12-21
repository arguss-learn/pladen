// Servicio de simulación solar y batería para PLADEN

class SolarService {
  constructor() {
    this.systemConfig = {
      panel: SolarService.defaultPanel(),
      battery: SolarService.defaultBattery(),
      powerLimit: {
        enabled: false,
        maxInput: 0 // Watts (0 = sin límite)
      },
      pv: SolarService.defaultPvConfig()
    };
    
    this.chart = null;
    this.chartData = [];
    this.isRunning = false;
    this.batteryLevel = 0; // Porcentaje de carga actual
    this.expectedProduction = 0; // Producción esperada del día
    this.actualProduction = 0; // Producción real acumulada
    
    // Optimización de rendimiento
    this.lastUpdateTime = 0;
    this.updateThrottle = 1000; // 1 segundo entre actualizaciones
    this.weatherDataCache = null;
    this.isUpdating = false;
    this.lastWeatherData = null;
    this.lastSimulation = null;
    this._timeLineTimer = null;
    
    // Registro de vistas del gráfico. Para añadir otra gráfica:
    // registerChartView('id', { title, yTitle, legend, type, datasets: () => [...] })
    // Vistas visibles en la interfaz. El resto se conserva para cálculos internos.
    this.visibleChartViews = ['pv', 'irradiance'];
    this.currentChartView = 'pv';
    this.chartViews = {
      accumulated: {
        title: 'Energía solar acumulada',
        yTitle: 'Energía acumulada (kWh)',
        legend: ['kWh Recibidos', 'kWh Pronosticados'],
        type: 'line',
        datasets: () => this.buildAccumulatedDatasets()
      },
      interval: {
        title: 'Energía recibida por intervalo (15 min)',
        yTitle: 'Energía por intervalo (kWh)',
        legend: ['kWh Recibidos (15 min)', 'kWh Pronosticados (15 min)'],
        legendColors: ['#34a853', 'rgba(26, 115, 232, 0.75)'],
        type: 'bar',
        datasets: () => this.buildIntervalDatasets()
      },
      pv: {
        title: 'Producción fotovoltaica (15 min)',
        yTitle: 'Energía FV por intervalo (kWh)',
        y1Title: 'Acumulado FV (kWh)',
        legend: ['FV recibida (15 min)', 'FV pronosticada (15 min)', 'Acumulado FV'],
        legendColors: ['#34a853', 'rgba(26, 115, 232, 0.55)', 'rgba(255, 152, 0, 0.65)'],
        type: 'bar',
        datasets: () => this.buildPvDatasets()
      },
      irradiance: {
        title: 'Irradiancia solar',
        yTitle: 'Irradiancia (W/m²)',
        legend: ['Irradiancia real', 'Irradiancia pronosticada'],
        legendColors: ['#fbbc04', 'rgba(26, 115, 232, 0.75)'],
        type: 'line',
        datasets: () => this.buildIrradianceDatasets()
      }
    };
    
    // Recordar la última vista elegida tras recargar
    try {
      const savedView = localStorage.getItem('pladen_chart_view');
      if (savedView && this.visibleChartViews.includes(savedView)) {
        this.currentChartView = savedView;
      }
    } catch (error) {
      // Ignorar si localStorage no está disponible
    }
    
    // Usar componentes comunes desde panels.js
    this.commonPanels = SolarComponents.getAvailablePanels();
    this.commonBatteries = SolarComponents.getAvailableBatteries();
    this.commonInverters = SolarComponents.getAvailableInverters();
    
    // La inicialización se realiza desde PLADENApp después de dbManager.init
  }

  // Panel por defecto (500 W) cuando no hay configuración guardada
  static defaultPanel() {
    return {
      id: 'custom-panel',
      name: 'Panel 500W',
      power: 500, // Watts
      area: 2, // m²
      efficiency: 0.2
    };
  }

  // Batería por defecto (1 kWh) cuando no hay configuración guardada
  static defaultBattery() {
    return {
      id: 'battery-1024wh',
      name: 'Batería 1kWh (1024Wh)',
      capacity: 1.024, // kWh
      currentCharge: 0, // kWh
      maxChargeRate: 0.5, // kW
      maxDischargeRate: 0.3, // kW
      voltage: 24,
      chemistry: 'LiFePO4',
      cycles: 3000,
      manufacturer: 'EcoFlow',
      description: 'Batería portátil EcoFlow de 1024Wh'
    };
  }

  // Configuración FV por defecto (persistida en systemConfig.pv)
  static defaultPvConfig() {
    return {
      panelId: 'custom-panel',
      quantity: 1,
      tiltDeg: 20,
      azimuthDeg: 180,
      performanceFactor: 0.82
    };
  }

  // Normalizar configuración del sistema con valores por defecto para FV
  normalizeSystemConfig(config) {
    const defaults = SolarService.defaultPvConfig();
    const base = config ? { ...config } : { ...this.systemConfig };
    const existingPv = (base && base.pv) ? base.pv : {};
    const panelPower = Number(base.panel && base.panel.power);
    if (!base.panel || !Number.isFinite(panelPower) || panelPower <= 0) {
      base.panel = SolarService.defaultPanel();
    } else {
      base.panel = {
        ...SolarService.defaultPanel(),
        ...base.panel,
        power: Math.max(10, Math.min(2000, panelPower))
      };
    }
    const panelId = existingPv.panelId || base.panel.id || defaults.panelId;
    const tilt = Number(existingPv.tiltDeg);
    const azimuth = Number(existingPv.azimuthDeg);
    const factor = Number(existingPv.performanceFactor);
    const quantity = parseInt(existingPv.quantity, 10);
    
    base.pv = {
      panelId,
      quantity: Number.isFinite(quantity) && quantity >= 1 ? quantity : defaults.quantity,
      tiltDeg: Number.isFinite(tilt) ? Math.max(0, Math.min(90, tilt)) : defaults.tiltDeg,
      azimuthDeg: Number.isFinite(azimuth) ? ((azimuth % 360) + 360) % 360 : defaults.azimuthDeg,
      performanceFactor: Number.isFinite(factor) ? Math.max(0.1, Math.min(1, factor)) : defaults.performanceFactor
    };
    
    if (base.battery && base.battery.id) {
      const capacity = Number(base.battery.capacity);
      if (Number.isFinite(capacity) && capacity > 0) {
        const currentCharge = Number(base.battery.currentCharge);
        base.battery = {
          ...base.battery,
          capacity,
          currentCharge: Number.isFinite(currentCharge)
            ? Math.max(0, Math.min(capacity, currentCharge))
            : 0
        };
      }
    } else {
      // Sin batería identificada: usar la batería por defecto (1 kWh)
      base.battery = SolarService.defaultBattery();
    }
    return base;
  }

  async init() {
    try {
      // Cargar configuración guardada
      const savedConfig = await dbManager.getSystemConfig();
      if (savedConfig) {
        this.systemConfig = this.normalizeSystemConfig(savedConfig);
      } else {
        this.systemConfig = this.normalizeSystemConfig(this.systemConfig);
      }
      
      // Respaldo de configuración FV en localStorage (por si IndexedDB falla o hay cambios recientes)
      try {
        const savedPv = JSON.parse(localStorage.getItem('pladen_pv_config') || 'null');
        if (savedPv && typeof savedPv === 'object') {
          this.systemConfig = this.normalizeSystemConfig({ ...this.systemConfig, pv: savedPv });
          const panel = SolarComponents.getPanelById(this.systemConfig.pv.panelId);
          if (panel) this.systemConfig.panel = panel;
        }
        localStorage.setItem('pladen_pv_config', JSON.stringify(this.systemConfig.pv));
      } catch (error) {
        // Ignorar si localStorage no está disponible
      }
      
      // Inicializar gráfico
      this.initChart();
      
      logger.info('SolarService', 'Servicio solar inicializado');
    } catch (error) {
      logger.error('SolarService', 'Error al inicializar servicio solar', error);
      PLADEN.showAlert('Error al inicializar servicio solar', 'error');
    }
  }

  // Etiqueta de hora para un índice de 15 minutos (0..95)
  quarterLabel(index) {
    const hours = Math.floor(index / 4);
    const minutes = String((index % 4) * 15).padStart(2, '0');
    return `${hours}:${minutes}`;
  }

  // Registrar nueva vista de gráfico (extensible)
  registerChartView(id, config) {
    if (!id || !config) return;
    this.chartViews[id] = config;
  }

  // Cambiar entre vistas de gráfico
  setChartView(viewId) {
    if (!this.chartViews[viewId] || this.currentChartView === viewId) return;
    if (!this.visibleChartViews.includes(viewId)) return;
    
    this.currentChartView = viewId;
    this.initChart(viewId);
    
    try {
      localStorage.setItem('pladen_chart_view', viewId);
    } catch (error) {
      // Ignorar si localStorage no está disponible
    }
    
    if (this.lastWeatherData) {
      this.weatherDataCache = null;
      this.updateMainChart(this.lastWeatherData);
    }
    
    logger.info('SolarService', 'Vista de gráfico cambiada', { view: viewId });
  }

  // Actualizar botones y título del selector de gráfico
  updateChartSwitchUI() {
    if (!this.visibleChartViews.includes(this.currentChartView)) {
      this.currentChartView = 'pv';
    }
    const view = this.chartViews[this.currentChartView] || this.chartViews.pv;
    const title = document.getElementById('chartTitle');
    if (title) title.textContent = view.title;
    
    document.querySelectorAll('.chart-view-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.view === this.currentChartView);
    });
  }

  // Datasets para vista acumulada
  buildAccumulatedDatasets() {
    const receivedData = this.chartData.map(d => d.isCurrent ? d.energy : null);
    const forecastData = this.chartData.map(d => d.energy);
    
    return [
      {
        label: this.chartViews.accumulated.legend[0],
        data: receivedData,
        borderColor: '#34a853',
        backgroundColor: 'rgba(52, 168, 83, 0.1)',
        fill: true,
        tension: 0.4,
        pointRadius: 0,
        pointHoverRadius: 6,
        pointHoverBackgroundColor: '#34a853',
        pointHoverBorderColor: '#fff',
        pointHoverBorderWidth: 2,
        spanGaps: false,
        segment: {
          borderColor: ctx => ctx.p0.parsed.y > 0 ? '#34a853' : 'transparent',
          backgroundColor: ctx => ctx.p0.parsed.y > 0 ? '#34a853' : 'transparent'
        }
      },
      {
        label: this.chartViews.accumulated.legend[1],
        data: forecastData,
        borderColor: '#1a73e8',
        backgroundColor: 'rgba(26, 115, 232, 0.1)',
        borderDash: [5, 5],
        fill: true,
        tension: 0.4,
        pointRadius: 0,
        pointHoverRadius: 6,
        pointHoverBackgroundColor: '#1a73e8',
        pointHoverBorderColor: '#fff',
        pointHoverBorderWidth: 2,
        segment: {
          borderColor: ctx => ctx.p0.parsed.y > 0 ? '#1a73e8' : 'transparent',
          backgroundColor: ctx => ctx.p0.parsed.y > 0 ? '#1a73e8' : 'transparent'
        }
      }
    ];
  }

  // Datasets para vista de energía por intervalo de 15 minutos
  buildIntervalDatasets() {
    const receivedData = this.chartData.map(d => d.isCurrent ? d.intervalEnergy : null);
    const forecastData = this.chartData.map(d => d.isCurrent ? null : d.intervalEnergy);
    
    return [
      {
        label: this.chartViews.interval.legend[0],
        data: receivedData,
        backgroundColor: 'rgba(52, 168, 83, 0.85)',
        borderColor: '#34a853',
        borderWidth: 0,
        borderRadius: 2
      },
      {
        label: this.chartViews.interval.legend[1],
        data: forecastData,
        backgroundColor: 'rgba(26, 115, 232, 0.55)',
        borderColor: '#1a73e8',
        borderWidth: 0,
        borderRadius: 2
      }
    ];
  }

  // Datasets para vista de producción fotovoltaica: barras 15 min + línea acumulada
  buildPvDatasets() {
    const receivedData = this.chartData.map(d => d.isCurrent ? d.pvEnergy : null);
    const forecastData = this.chartData.map(d => d.isCurrent ? null : d.pvEnergy);
    const accumulatedData = this.chartData.map(d => d.pvAccumulated);
    
    return [
      {
        type: 'bar',
        label: this.chartViews.pv.legend[0],
        data: receivedData,
        backgroundColor: 'rgba(52, 168, 83, 0.85)',
        borderColor: '#34a853',
        borderWidth: 0,
        borderRadius: 2,
        yAxisID: 'y',
        order: 2
      },
      {
        type: 'bar',
        label: this.chartViews.pv.legend[1],
        data: forecastData,
        backgroundColor: 'rgba(26, 115, 232, 0.55)',
        borderColor: '#1a73e8',
        borderWidth: 0,
        borderRadius: 2,
        yAxisID: 'y',
        order: 2
      },
      {
        type: 'line',
        label: this.chartViews.pv.legend[2],
        data: accumulatedData,
        borderColor: 'rgba(255, 152, 0, 0.65)',
        backgroundColor: 'transparent',
        borderWidth: 2,
        fill: false,
        tension: 0.4,
        pointRadius: 0,
        pointHoverRadius: 5,
        pointHoverBackgroundColor: 'rgba(255, 152, 0, 0.8)',
        pointHoverBorderColor: '#fff',
        pointHoverBorderWidth: 2,
        yAxisID: 'y1',
        order: 1
      }
    ];
  }

  // Datasets para vista de irradiancia solar pura (W/m²)
  buildIrradianceDatasets() {
    const receivedData = this.chartData.map(d => d.isCurrent ? d.irradiance : null);
    const forecastData = this.chartData.map(d => d.isCurrent ? null : d.irradiance);
    
    return [
      {
        label: this.chartViews.irradiance.legend[0],
        data: receivedData,
        borderColor: '#fbbc04',
        backgroundColor: 'rgba(251, 188, 4, 0.1)',
        fill: true,
        tension: 0.4,
        pointRadius: 0,
        pointHoverRadius: 6,
        pointHoverBackgroundColor: '#fbbc04',
        pointHoverBorderColor: '#fff',
        pointHoverBorderWidth: 2,
        spanGaps: false,
        segment: {
          borderColor: ctx => ctx.p0.parsed.y > 0 ? '#fbbc04' : 'transparent',
          backgroundColor: ctx => ctx.p0.parsed.y > 0 ? '#fbbc04' : 'transparent'
        }
      },
      {
        label: this.chartViews.irradiance.legend[1],
        data: forecastData,
        borderColor: '#1a73e8',
        backgroundColor: 'rgba(26, 115, 232, 0.1)',
        borderDash: [5, 5],
        fill: true,
        tension: 0.4,
        pointRadius: 0,
        pointHoverRadius: 6,
        pointHoverBackgroundColor: '#1a73e8',
        pointHoverBorderColor: '#fff',
        pointHoverBorderWidth: 2,
        segment: {
          borderColor: ctx => ctx.p0.parsed.y > 0 ? '#1a73e8' : 'transparent',
          backgroundColor: ctx => ctx.p0.parsed.y > 0 ? '#1a73e8' : 'transparent'
        }
      }
    ];
  }

  // Plugin de Chart.js: línea vertical discontinua en la hora actual
  drawCurrentTimeLine(chart) {
    const { ctx, chartArea, scales } = chart;
    if (!chartArea || !scales || !scales.x) return;
    
    const now = new Date();
    const currentHour = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
    const xScale = scales.x;
    const maxIndex = chart.data.labels.length - 1;
    if (maxIndex < 0) return;
    
    const indexFloat = Math.min(Math.max(currentHour * 4, 0), maxIndex);
    const low = Math.floor(indexFloat);
    const high = Math.min(low + 1, maxIndex);
    const frac = indexFloat - low;
    const xLow = xScale.getPixelForValue(low);
    const xHigh = xScale.getPixelForValue(high);
    const x = xLow + (xHigh - xLow) * frac;
    
    ctx.save();
    
    // Línea vertical discontinua
    ctx.beginPath();
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ea4335';
    ctx.moveTo(x, chartArea.top);
    ctx.lineTo(x, chartArea.bottom);
    ctx.stroke();
    ctx.setLineDash([]);
    
    // Etiqueta con la hora actual
    const label = now.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
    ctx.font = '500 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    const textWidth = ctx.measureText(label).width;
    const paddingX = 5;
    const boxWidth = textWidth + paddingX * 2;
    const boxHeight = 18;
    let boxX = x - boxWidth / 2;
    boxX = Math.max(chartArea.left, Math.min(boxX, chartArea.right - boxWidth));
    const boxY = chartArea.top + 4;
    
    ctx.fillStyle = '#ea4335';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(boxX, boxY, boxWidth, boxHeight, 4);
    } else {
      ctx.rect(boxX, boxY, boxWidth, boxHeight);
    }
    ctx.fill();
    
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, boxX + boxWidth / 2, boxY + boxHeight / 2 + 0.5);
    
    ctx.restore();
  }

  // Iniciar temporizador: refresca datos dependientes de la hora cada minuto
  startTimeLineTicker() {
    if (this._timeLineTimer) {
      clearInterval(this._timeLineTimer);
    }
    this._timeLineTimer = setInterval(() => {
      this.refreshForCurrentTime();
    }, 60000);
  }

  // Recalcular simulación y métricas con la hora actual (recibido/estimado/estado de carga)
  refreshForCurrentTime() {
    if (!this.chart) return;
    if (!this.lastWeatherData || this.isUpdating) {
      this.chart.draw();
      return;
    }
    this.isUpdating = true;
    try {
      const simulation = this.simulateBatteryDay(this.lastWeatherData);
      this.lastSimulation = simulation;
      const view = this.chartViews[this.currentChartView] || this.chartViews.pv;
      this.chart.data.datasets = view.datasets();
      this.chart.update('none');
      this.updateEnergyMetrics(simulation);
      this.updateRealProduction(this.lastWeatherData);
    } finally {
      this.isUpdating = false;
    }
  }

  // Inicializar gráfico principal
  initChart(viewId = this.currentChartView) {
    if (!this.visibleChartViews.includes(viewId)) viewId = 'pv';
    this.currentChartView = viewId;
    const view = this.chartViews[viewId];
    
    const canvas = document.getElementById('mainChart');
    const ctx = canvas.getContext('2d');
    
    // Destruir gráfico anterior si existe
    if (this.chart) {
      this.chart.destroy();
      this.chart = null;
    }
    if (this._hoverHandler) {
      canvas.removeEventListener('mousemove', this._hoverHandler);
    }
    
    // Crear datos iniciales con intervalos de 15 minutos (96 puntos)
    if (!this.chartData || this.chartData.length !== 96) {
      this.chartData = Array.from({ length: 96 }, (_, i) => ({
        hour: i / 4,
        energy: 0,
        intervalEnergy: 0,
        pvEnergy: 0,
        pvAccumulated: 0,
        production: 0,
        isCurrent: false
      }));
    }
    
    const labels = Array.from({ length: 96 }, (_, i) => this.quarterLabel(i));
    
    // Escalas: la vista FV añade un eje derecho para el acumulado
    const scales = {
      y: {
        beginAtZero: true,
        title: {
          display: true,
          text: view.yTitle,
          font: {
            size: 14,
            weight: 'bold'
          }
        },
        ticks: {
          callback: function(value) {
            // Formato diferente para irradiancia (sin decimales o con 1 decimal)
            if (view.yTitle && view.yTitle.includes('W/m²')) {
              return Number(value).toFixed(0);
            }
            return Number(value).toFixed(2);
          },
          font: {
            size: 12
          }
        },
        grid: {
          color: 'rgba(0, 0, 0, 0.05)'
        }
      },
      x: {
        title: {
          display: true,
          text: 'Hora del día',
          font: {
            size: 14,
            weight: 'bold'
          }
        },
        ticks: {
          autoSkip: true,
          maxTicksLimit: 24,
          maxRotation: 45,
          minRotation: 45,
          font: {
            size: 12
          }
        },
        grid: {
          color: 'rgba(0, 0, 0, 0.05)'
        }
      }
    };
    if (view.y1Title) {
      scales.y1 = {
        position: 'right',
        beginAtZero: true,
        title: {
          display: true,
          text: view.y1Title,
          font: {
            size: 13,
            weight: 'bold'
          }
        },
        ticks: {
          callback: function(value) {
            return Number(value).toFixed(2);
          },
          font: {
            size: 12
          }
        },
        grid: {
          drawOnChartArea: false
        }
      };
    }
    
    // Crear gráfico
    this.chart = new Chart(ctx, {
      type: view.type,
      data: {
        labels,
        datasets: view.datasets()
      },
      plugins: [
        {
          id: 'currentTimeLine',
          afterDatasetsDraw: chart => this.drawCurrentTimeLine(chart)
        }
      ],
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false
        },
        plugins: {
          legend: {
            display: false // Usaremos leyenda personalizada
          },
          tooltip: {
            mode: 'index',
            intersect: false,
            backgroundColor: 'rgba(0, 0, 0, 0.8)',
            titleColor: '#fff',
            bodyColor: '#fff',
            borderColor: '#ddd',
            borderWidth: 1,
            cornerRadius: 8,
            displayColors: true,
            callbacks: {
              title: function(context) {
                return `Hora: ${context[0].label}`;
              },
              label: function(context) {
                const datasetLabel = context.dataset.label || '';
                const raw = context.parsed.y;
                if (raw === null || raw === undefined || Number.isNaN(raw)) return null;
                
                // Formato diferente para irradiancia
                if (view.yTitle && view.yTitle.includes('W/m²')) {
                  return `${datasetLabel}: ${Number(raw).toFixed(0)} W/m²`;
                }
                
                const axis = context.dataset.yAxisID === 'y1' ? 'acumulado' : 'intervalo';
                return `${datasetLabel} (${axis}): ${Number(raw).toFixed(3)} kWh`;
              },
              afterLabel: function(context) {
                const hourData = this.chartData[context.dataIndex];
                if (!hourData) return '';
                const datasetLabel = context.dataset.label || '';
                const source = datasetLabel.indexOf('Acumulado') !== -1
                  ? 'Acumulado del día'
                  : (datasetLabel.indexOf('pronosticada') !== -1 || datasetLabel.indexOf('Pronosticados') !== -1
                    ? 'Pronóstico'
                    : 'Datos reales');
                return `Tipo: ${source}`;
              }.bind(this)
            }
          }
        },
        scales,
        animation: {
          duration: 500,
          easing: 'easeInOutQuart'
        }
      }
    });
    
    // Actualizar periódicamente la línea de hora actual
    this.startTimeLineTicker();
    
    // Crear leyenda personalizada
    this.createLegend(viewId);
    
    // Añadir evento de hover para puntos
    this._hoverHandler = this.handleChartHover.bind(this);
    canvas.addEventListener('mousemove', this._hoverHandler);
    
    this.updateChartSwitchUI();
  }
  
  // Crear leyenda personalizada
  createLegend(viewId = this.currentChartView) {
    const chartContainer = document.querySelector('.chart-container');
    const view = this.chartViews[viewId] || this.chartViews.pv;
    const legendLabels = view.legend || ['kWh Recibidos', 'kWh Pronosticados'];
    const legendColors = view.legendColors || ['#34a853', '#1a73e8'];
    
    // Eliminar leyenda existente
    const existingLegend = chartContainer.querySelector('.chart-legend');
    if (existingLegend) {
      existingLegend.remove();
    }
    
    // Crear nueva leyenda
    const legend = document.createElement('div');
    legend.className = 'chart-legend';
    
    legendLabels.forEach((text, index) => {
      const item = document.createElement('div');
      item.className = 'legend-item';
      
      const color = document.createElement('div');
      color.className = `legend-color ${index === 0 ? 'received' : 'forecast'}`;
      if (legendColors[index]) {
        color.style.backgroundColor = legendColors[index];
      }
      
      const label = document.createElement('span');
      label.textContent = text;
      
      item.appendChild(color);
      item.appendChild(label);
      legend.appendChild(item);
    });
    
    // Leyenda hora actual
    const currentItem = document.createElement('div');
    currentItem.className = 'legend-item';
    
    const currentColor = document.createElement('div');
    currentColor.className = 'legend-color current';
    currentColor.style.backgroundColor = '#ea4335';
    
    const currentLabel = document.createElement('span');
    currentLabel.textContent = 'Hora Actual';
    
    currentItem.appendChild(currentColor);
    currentItem.appendChild(currentLabel);
    
    legend.appendChild(currentItem);
    
    chartContainer.appendChild(legend);
  }

  // Manejar hover en el gráfico
  handleChartHover(event) {
    const points = this.chart.getElementsAtEventForMode(event, 'nearest', { intersect: true }, true);
    
    if (points.length) {
      const firstPoint = points[0];
      const value = this.chart.data.datasets[firstPoint.datasetIndex].data[firstPoint.index];
      const label = this.chart.data.labels[firstPoint.index];
      
      // Actualizar cursor
      event.target.style.cursor = 'pointer';
    } else {
      event.target.style.cursor = 'default';
    }
  }

  // Producción FV diaria estimada para un día (inclinación, orientación, panel, cantidad y factor)
  calculateDayPvProduction(dayData) {
    if (!dayData) return 0;
    const pvConfig = this.normalizeSystemConfig(this.systemConfig).pv;
    const panelPowerW = Number(this.systemConfig.panel && this.systemConfig.panel.power) || 0;
    const pvPowerKW = (panelPowerW * pvConfig.quantity) / 1000;
    const performanceFactor = pvConfig.performanceFactor;
    
    const tiltedQuarter = Array.isArray(dayData.quarterHourlyTilted) && dayData.quarterHourlyTilted.length >= 96
      ? dayData.quarterHourlyTilted
      : null;
    const quarter = Array.isArray(dayData.quarterHourly) && dayData.quarterHourly.length >= 96
      ? dayData.quarterHourly
      : null;
    
    if (tiltedQuarter || quarter) {
      const series = tiltedQuarter || quarter;
      let total = 0;
      for (let i = 0; i < 96; i++) {
        const irradiance = Number(series[i] && series[i].irradiance) || 0;
        total += Math.max(0, (irradiance / 1000) * pvPowerKW * 0.25 * performanceFactor);
      }
      return total;
    }
    
    if (Array.isArray(dayData.hourly) && dayData.hourly.length > 0) {
      const stepHours = dayData.hourly.length > 24 ? 0.5 : 1;
      return dayData.hourly.reduce((sum, item) => {
        const irradiance = Number(item && item.irradiance) || 0;
        return sum + Math.max(0, (irradiance / 1000) * pvPowerKW * stepHours * performanceFactor);
      }, 0);
    }
    
    return 0;
  }
  
  // Producción máxima teórica diaria (kWh): potencia pico × horas de sol
  calculateDayMaxProduction(dayData) {
    if (!dayData) return 0;
    const pvConfig = this.normalizeSystemConfig(this.systemConfig).pv;
    const panelPowerW = Number(this.systemConfig.panel && this.systemConfig.panel.power) || 0;
    const pvPowerKW = (panelPowerW * pvConfig.quantity) / 1000;
    let sunHours = Number(dayData.sunHours);
    if (!Number.isFinite(sunHours) || sunHours < 0) {
      sunHours = Array.isArray(dayData.hourly)
        ? dayData.hourly.filter(h => Number(h && h.irradiance) > 100).length
        : 0;
    }
    return Math.max(0, pvPowerKW * sunHours);
  }
  
  // Calcular producción solar
  calculateProduction(irradiance, panel) {
    // Producción = Irradiancia × Área × Eficiencia
    const production = (irradiance * panel.area * panel.efficiency) / 1000; // kW
    return Math.max(0, production);
  }

  // Calcular carga de batería con límite de potencia
  calculateBatteryCharge(production, battery, powerLimit) {
    // Convertir producción a kW
    const productionKW = production;
    
    // Aplicar límite de potencia si está habilitado
    let limitedProduction = productionKW;
    if (powerLimit.enabled && powerLimit.maxInput > 0) {
      limitedProduction = Math.min(productionKW, powerLimit.maxInput / 1000);
    }
    
    // Limitar por tasa de carga máxima de la batería
    const maxCharge = battery.maxChargeRate;
    const actualCharge = Math.min(limitedProduction, maxCharge);
    
    // Calcular nueva carga
    const newCharge = Math.min(
      battery.capacity,
      battery.currentCharge + actualCharge
    );
    
    return {
      charge: newCharge,
      chargeRate: actualCharge,
      isFull: newCharge >= battery.capacity,
      productionLimited: productionKW !== limitedProduction
    };
  }

  // Simular carga de batería para el día
  simulateBatteryDay(weatherData) {
    const simulation = {
      startCharge: this.systemConfig.battery.currentCharge,
      endCharge: this.systemConfig.battery.currentCharge,
      totalProduction: 0,
      totalLimitedProduction: 0,
      maxCharge: 0,
      chargeTimes: [],
      powerLimitActive: false,
      totalPvProduction: 0
    };
    
    // Reiniciar producción esperada inicial
    this.expectedProduction = 0;
    
    const now = new Date();
    const currentTime = now.getHours() + now.getMinutes() / 60;
    const quarterHourly = weatherData.today && Array.isArray(weatherData.today.quarterHourly)
      ? weatherData.today.quarterHourly
      : null;
    const useQuarter = quarterHourly && quarterHourly.length >= 96;
    const hourly = weatherData.today && Array.isArray(weatherData.today.hourly)
      ? weatherData.today.hourly
      : [];
    const tiltedQuarter = weatherData.today && Array.isArray(weatherData.today.quarterHourlyTilted)
      ? weatherData.today.quarterHourlyTilted
      : null;
    const useTilted = tiltedQuarter && tiltedQuarter.length >= 96;
    
    // Configuración FV: potencia instalada total y factor de rendimiento
    const pvConfig = this.normalizeSystemConfig(this.systemConfig).pv;
    const panelPowerW = Number(this.systemConfig.panel && this.systemConfig.panel.power) || 0;
    const pvPowerKW = (panelPowerW * pvConfig.quantity) / 1000;
    const performanceFactor = pvConfig.performanceFactor;
    
    // Simular cada intervalo de 15 minutos (96 intervalos)
    for (let i = 0; i < 96; i++) {
      const hour = i / 4; // Hora decimal
      let irradiance = 0;
      
      if (useQuarter) {
        irradiance = Number(quarterHourly[i].irradiance) || 0;
      } else {
        const hourData = hourly.find(h => Math.floor(h.hour) === Math.floor(hour));
        irradiance = hourData ? (Number(hourData.irradiance) || 0) : 0;
      }
      
      // Calcular producción para este intervalo de 15 minutos (0.25 h)
      const production = this.calculateProduction(
        irradiance,
        this.systemConfig.panel
      ) * 0.25;
      
      // Calcular carga con límite de potencia
      const batteryResult = this.calculateBatteryCharge(
        production,
        this.systemConfig.battery,
        this.systemConfig.powerLimit
      );
      
      // Actualizar datos de simulación
      simulation.totalProduction += production;
      if (batteryResult.productionLimited) {
        simulation.totalLimitedProduction += production - (batteryResult.chargeRate * 0.25);
        simulation.powerLimitActive = true;
      }
      simulation.maxCharge = Math.max(simulation.maxCharge, batteryResult.charge);
      
      // Acumulado siempre creciente; intervalo guarda la energía de esos 15 min
      const previousEnergy = i > 0 ? (this.chartData[i - 1]?.energy || 0) : 0;
      const currentEnergy = previousEnergy + production;
      
      // Producción fotovoltaica específica (irradiancia inclinada + potencia instalada + rendimiento)
      let tiltedIrradiance = irradiance;
      if (useTilted) {
        const tiltedValue = Number(tiltedQuarter[i].irradiance);
        tiltedIrradiance = Number.isFinite(tiltedValue) ? tiltedValue : 0;
      }
      const pvEnergy = Math.max(0, (tiltedIrradiance / 1000) * pvPowerKW * 0.25 * performanceFactor);
      simulation.totalPvProduction += pvEnergy;
      const previousPv = i > 0 ? (this.chartData[i - 1]?.pvAccumulated || 0) : 0;
      const pvAccumulated = previousPv + pvEnergy;
      
      this.chartData[i] = {
        hour,
        energy: currentEnergy,
        intervalEnergy: production,
        pvEnergy,
        pvAccumulated,
        irradiance, // Guardar valor de irradiancia pura
        production,
        isCurrent: hour <= currentTime
      };
      
      // Registrar horas de carga
      if (production > 0) {
        simulation.chargeTimes.push({
          hour: Math.floor(hour),
          production,
          chargeRate: batteryResult.chargeRate,
          isLimited: batteryResult.productionLimited
        });
      }
    }
    
    simulation.endCharge = Math.min(
      this.systemConfig.battery.capacity,
      this.systemConfig.battery.currentCharge + simulation.totalProduction
    );
    
    // Producción esperada = total fotovoltaico según configuración (panel, cantidad, inclinación, orientación, factor)
    this.expectedProduction = simulation.totalPvProduction;
    this.updateComparison();
    
    return simulation;
  }

  // Función throttled para optimizar actualizaciones
  throttleUpdate(func, limit) {
    return (...args) => {
      const now = Date.now();
      if (now - this.lastUpdateTime >= limit) {
        this.lastUpdateTime = now;
        return func.apply(this, args);
      }
    };
  }

  // Actualizar gráfico principal (optimizado)
  updateMainChart(weatherData, options = {}) {
    if (!this.chart || this.isUpdating) return;
    
    const force = !!(options && options.force);
    this.isUpdating = true;
    
    try {
      // Mismos datos: recalcular sin animación. Distintos (o forzado): animar.
      const sameData = !force && this.weatherDataCache === weatherData;
      
      this.weatherDataCache = weatherData;
      this.lastWeatherData = weatherData;
      
      // Simular día completo (96 intervalos de 15 minutos)
      const simulation = this.simulateBatteryDay(weatherData);
      this.lastSimulation = simulation;
      
      // Obtener datasets según la vista activa
      const view = this.chartViews[this.currentChartView] || this.chartViews.pv;
      this.chart.data.datasets = view.datasets();
      
      // Actualizar gráfico con animación suave (sin animación si los datos no cambiaron)
      this.chart.update(sameData ? 'none' : 'active');
      
      // Actualizar métricas de energía e indicadores globales (incluye estado de batería)
      this.updateEnergyMetrics(simulation);
      
      // Refrescar pronóstico extendido (hoy, mañana, pasado mañana) con nueva configuración/datos
      if (window.weatherService && typeof weatherService.updateForecast === 'function') {
        weatherService.updateForecast(weatherData);
      }
      
      return simulation;
    } finally {
      this.isUpdating = false;
    }
  }

  // Crear versión throttled de updateMainChart
  throttledUpdateMainChart = this.throttleUpdate(this.updateMainChart, 1000);

  // Actualizar producción real basado en hora actual (energía FV según configuración)
  updateRealProduction(weatherData) {
    if (Array.isArray(this.chartData) && this.chartData.length === 96) {
      this.updateActualProduction(this.getPvEnergySplit().received);
      return;
    }
    
    const now = new Date();
    const currentTime = now.getHours() + now.getMinutes() / 60;
    const today = weatherData && weatherData.today;
    if (!today) return;
    
    const pvConfig = this.normalizeSystemConfig(this.systemConfig).pv;
    const panelPowerW = Number(this.systemConfig.panel && this.systemConfig.panel.power) || 0;
    const pvPowerKW = (panelPowerW * pvConfig.quantity) / 1000;
    const performanceFactor = pvConfig.performanceFactor;
    const tiltedQuarter = Array.isArray(today.quarterHourlyTilted) && today.quarterHourlyTilted.length >= 96
      ? today.quarterHourlyTilted
      : null;
    const horizontalQuarter = Array.isArray(today.quarterHourly) && today.quarterHourly.length >= 96
      ? today.quarterHourly
      : null;
    
    let accumulatedProduction = 0;
    if (horizontalQuarter) {
      horizontalQuarter.forEach((item, index) => {
        if (index / 4 <= currentTime) {
          const tilted = tiltedQuarter
            ? (Number(tiltedQuarter[index].irradiance) || 0)
            : (Number(item.irradiance) || 0);
          accumulatedProduction += Math.max(0, (tilted / 1000) * pvPowerKW * 0.25 * performanceFactor);
        }
      });
    } else if (Array.isArray(today.hourly)) {
      today.hourly.forEach(item => {
        const hour = Math.floor(item.hour);
        if (hour < currentTime) {
          const fraction = Math.min(1, currentTime - hour);
          const tilted = Number(item.irradiance) || 0;
          accumulatedProduction += Math.max(0, (tilted / 1000) * pvPowerKW * fraction * performanceFactor);
        }
      });
    }
    
    this.updateActualProduction(accumulatedProduction);
  }

  // Actualizar métricas de energía (usan la configuración FV: panel, cantidad, inclinación, orientación y factor)
  updateEnergyMetrics(simulation) {
    const split = this.getPvEnergySplit();
    const receivedTotal = split.received;
    const estimatedTotal = split.remaining;
    // Total del día (completo) = recibido hasta ahora + estimado restante
    const dayTotal = receivedTotal + estimatedTotal;
    
    // Actualizar UI
    const receivedEl = document.getElementById('energyReceived');
    const estimatedEl = document.getElementById('energyEstimated');
    const totalEl = document.getElementById('totalEnergy');
    if (receivedEl) receivedEl.textContent = `${receivedTotal.toFixed(2)} kWh (recibido hasta ahora)`;
    if (estimatedEl) estimatedEl.textContent = `${estimatedTotal.toFixed(2)} kWh (estimado restante del día)`;
    if (totalEl) totalEl.textContent = `${dayTotal.toFixed(2)} kWh (total día)`;
    
    const receivedPctEl = document.getElementById('energyReceivedPct');
    const estimatedPctEl = document.getElementById('energyEstimatedPct');
    const receivedPct = dayTotal > 0 ? Math.round((receivedTotal / dayTotal) * 100) : 0;
    const estimatedPct = dayTotal > 0 ? Math.max(0, 100 - receivedPct) : 0;
    if (receivedPctEl) receivedPctEl.textContent = `${receivedPct}% del día (hasta ahora)`;
    if (estimatedPctEl) estimatedPctEl.textContent = `${estimatedPct}% restante`;
    
    // Actualizar estado de batería
    this.updateBatteryStatus();
  }

  // Guardar configuración del sistema
  async saveSystemConfig(config, options = {}) {
    const silent = !!(options && options.silent);
    this.systemConfig = this.normalizeSystemConfig(config);
    
    // Respaldo de configuración FV en localStorage
    try {
      localStorage.setItem('pladen_pv_config', JSON.stringify(this.systemConfig.pv));
    } catch (error) {
      logger.warn('SolarService', 'No se pudo guardar configuración FV en localStorage', error);
    }
    
    try {
      await dbManager.saveSystemConfig(this.systemConfig);
      if (!silent) {
        logger.info('SolarService', 'Configuración guardada exitosamente');
        PLADEN.showAlert('Configuración guardada exitosamente', 'info');
      } else {
        logger.debug('SolarService', 'Configuración guardada automáticamente');
      }
    } catch (error) {
      logger.error('SolarService', 'Error al guardar configuración', error);
      if (!silent) PLADEN.showAlert('Error al guardar configuración', 'error');
    }
  }

  // Cargar configuración guardada
  async loadSystemConfig() {
    try {
      const config = await dbManager.getSystemConfig();
      if (config) {
        this.systemConfig = this.normalizeSystemConfig(config);
        logger.debug('SolarService', 'Configuración cargada', {
          panel: this.systemConfig.panel?.id || 'default',
          battery: this.systemConfig.battery?.id || 'default',
          powerLimit: this.systemConfig.powerLimit,
          pv: this.systemConfig.pv
        });
        return this.systemConfig;
      } else {
        this.systemConfig = this.normalizeSystemConfig(this.systemConfig);
        logger.info('SolarService', 'No hay configuración guardada, usando valores por defecto');
        return null;
      }
    } catch (error) {
      logger.error('SolarService', 'Error al cargar configuración', error);
      return null;
    }
  }

  // Obtener paneles disponibles
  getAvailablePanels() {
    return SolarComponents.getAvailablePanels();
  }

  // Obtener baterías disponibles
  getAvailableBatteries() {
    return SolarComponents.getAvailableBatteries();
  }

  // Obtener inversores disponibles
  getAvailableInverters() {
    return SolarComponents.getAvailableInverters();
  }

  // Agregar panel personalizado
  addCustomPanel(panel) {
    return SolarComponents.addCustomPanel(panel);
  }

  // Agregar batería personalizada
  addCustomBattery(battery) {
    return SolarComponents.addCustomBattery(battery);
  }

  // Agregar inversor personalizado
  addCustomInverter(inverter) {
    return SolarComponents.addCustomInverter(inverter);
  }

  // Calcular autonomía de batería
  calculateBatteryAutonomy(consumption, battery) {
    // Autonomía = Capacidad / Consumo
    const autonomy = battery.capacity / consumption;
    const hours = Math.floor(autonomy);
    const minutes = Math.floor((autonomy - hours) * 60);
    
    return {
      hours,
      minutes,
      total: autonomy
    };
  }

  // Calcular tiempo de carga completo
  calculateFullChargeTime(battery, production) {
    // Tiempo = (Capacidad - Carga actual) / Tasa de carga
    const remainingCapacity = battery.capacity - battery.currentCharge;
    const chargeRate = production * this.systemConfig.inverter.efficiency;
    
    if (chargeRate <= 0) return null;
    
    const hours = remainingCapacity / chargeRate;
    const fullHours = Math.floor(hours);
    const fullMinutes = Math.floor((hours - fullHours) * 60);
    
    return {
      hours: fullHours,
      minutes: fullMinutes,
      total: hours
    };
  }

  // Obtener estado actual del sistema
  getSystemStatus() {
    const battery = this.systemConfig.battery;
    const chargePercentage = (battery.currentCharge / battery.capacity) * 100;
    
    return {
      battery: {
        charge: battery.currentCharge,
        capacity: battery.capacity,
        percentage: chargePercentage,
        status: chargePercentage > 80 ? 'Alta' : 
                chargePercentage > 50 ? 'Media' : 'Baja'
      },
      panel: this.systemConfig.panel,
      inverter: this.systemConfig.inverter
    };
  }

  // Simular escenario de consumo
  simulateConsumptionScenario(consumptionProfile) {
    const simulation = {
      battery: { ...this.systemConfig.battery },
      energyBalance: [],
      criticalMoments: []
    };
    
    for (let hour = 0; hour < 24; hour++) {
      const consumption = consumptionProfile[hour] || 0;
      const production = this.chartData[hour]?.production || 0;
      
      // Calcular balance de energía
      const balance = production - consumption;
      
      // Actualizar carga de batería
      if (balance > 0) {
        // Cargar batería
        const chargeRate = Math.min(balance, this.systemConfig.battery.maxChargeRate);
        const effectiveCharge = chargeRate * this.systemConfig.inverter.efficiency;
        simulation.battery.currentCharge = Math.min(
          simulation.battery.capacity,
          simulation.battery.currentCharge + effectiveCharge
        );
      } else {
        // Descargar batería
        const dischargeRate = Math.min(Math.abs(balance), this.systemConfig.battery.maxDischargeRate);
        simulation.battery.currentCharge = Math.max(
          0,
          simulation.battery.currentCharge - dischargeRate
        );
      }
      
      // Guardar datos
      simulation.energyBalance.push({
        hour,
        production,
        consumption,
        balance,
        batteryCharge: simulation.battery.currentCharge
      });
      
      // Detectar momentos críticos
      if (simulation.battery.currentCharge <= 0.1) {
        simulation.criticalMoments.push({
          hour,
          issue: 'Batería casi vacía'
        });
      }
    }
    
    return simulation;
  }

  // Establecer nivel de batería
  setBatteryLevel(percentage) {
    this.batteryLevel = Math.max(0, Math.min(100, percentage));
    this.systemConfig.battery.currentCharge = (this.batteryLevel / 100) * this.systemConfig.battery.capacity;
    logger.debug('SolarService', 'Nivel de batería actualizado', {
      percentage: this.batteryLevel,
      currentCharge: this.systemConfig.battery.currentCharge
    });
    this.updateBatteryStatus();
    this.updateComparison();
    
    // Guardar estado en localStorage
    this.saveBatteryState();
  }

  // Guardar estado de batería
  saveBatteryState() {
    try {
      const batteryState = {
        level: this.batteryLevel,
        timestamp: new Date().toISOString(),
        config: this.systemConfig
      };
      localStorage.setItem('pladen_battery_state', JSON.stringify(batteryState));
    } catch (error) {
      logger.error('SolarService', 'Error al guardar estado de batería', error);
    }
  }

  // Cargar estado de batería
  async loadBatteryState() {
    try {
      const savedState = localStorage.getItem('pladen_battery_state');
      if (savedState) {
        const batteryState = JSON.parse(savedState);
        
        // Verificar si el estado no es muy antiguo (menos de 24 horas)
        const now = new Date();
        const savedTime = new Date(batteryState.timestamp);
        const hoursDiff = (now - savedTime) / (1000 * 60 * 60);
        
        if (hoursDiff < 24) {
          this.batteryLevel = batteryState.level;
          this.systemConfig.battery.currentCharge = (this.batteryLevel / 100) * this.systemConfig.battery.capacity;
          
          // Actualizar UI
          this.updateBatteryStatus();
          
          // Recalcular estimados
          if (window.weatherService && window.weatherService.currentLocation) {
            const weatherData = await window.weatherService.getWeatherData();
            this.updateMainChart(weatherData);
          }
          
          return true;
        }
      }
      return false;
    } catch (error) {
      logger.error('SolarService', 'Error al cargar estado de batería', error);
      return false;
    }
  }

  // Dividir la producción FV del día según la hora actual:
  // recibido (intervalos completos + parte transcurrida del intervalo actual) y restante.
  getPvEnergySplit(maxIntervalEnergy = Infinity) {
    const result = { received: 0, remaining: 0 };
    if (!this.chartData || !Array.isArray(this.chartData) || this.chartData.length === 0) {
      return result;
    }
    const now = new Date();
    const currentTime = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
    const interval = 0.25;
    for (let i = 0; i < this.chartData.length; i++) {
      const data = this.chartData[i];
      const energy = Math.min(data.pvEnergy || 0, maxIntervalEnergy);
      const start = data.hour;
      const end = start + interval;
      if (currentTime >= end) {
        result.received += energy;
      } else if (currentTime <= start) {
        result.remaining += energy;
      } else {
        const elapsed = (currentTime - start) / interval;
        result.received += energy * elapsed;
        result.remaining += energy * (1 - elapsed);
      }
    }
    return result;
  }

  // Calcular producción FV estimada restante del día (desde hora actual hasta final del día)
  calculateRemainingPvProduction() {
    return this.getPvEnergySplit().remaining;
  }

  // Actualizar estado de batería en la UI
  updateBatteryStatus() {
    const capacity = Number(this.systemConfig.battery.capacity) || 0;
    const currentCapacity = capacity > 0 ? Math.min(capacity, (this.batteryLevel / 100) * capacity) : 0;
    const currentEl = document.getElementById('currentCapacity');
    if (currentEl) currentEl.textContent = `${currentCapacity.toFixed(2)} kWh`;
    
    // Producción FV restante del día; aplica límite de potencia de entrada si existe
    const limit = this.systemConfig.powerLimit;
    const hasLimit = limit && limit.enabled && Number(limit.maxInput) > 0;
    const split = hasLimit
      ? this.getPvEnergySplit((Number(limit.maxInput) / 1000) * 0.25)
      : this.getPvEnergySplit();
    const remainingPv = split.remaining;
    
    // Energía disponible al final del día (carga actual + producción restante)
    const energyAvailable = currentCapacity + remainingPv;
    const finalCharge = capacity > 0 ? Math.min(capacity, energyAvailable) : energyAvailable;
    const finalPercent = capacity > 0 ? (finalCharge / capacity) * 100 : 0;
    const surplus = Math.max(0, energyAvailable - capacity);
    
    // Estado de carga: energía realmente añadida a la batería (limitada por su capacidad)
    const room = Math.max(0, capacity - currentCapacity);
    const addedEnergy = Math.max(0, finalCharge - currentCapacity);
    const isFull = capacity > 0 && currentCapacity >= capacity - 1e-9;
    const canFullyCharge = !isFull && remainingPv >= room;
    let chargeStatus;
    let chargeClass;
    if (isFull) {
      chargeStatus = 'Batería llena';
      chargeClass = 'status-value can-charge';
    } else if (canFullyCharge) {
      chargeStatus = 'Sí, se puede cargar completamente';
      chargeClass = 'status-value can-charge';
    } else if (addedEnergy > 0) {
      chargeStatus = `Parcialmente: +${addedEnergy.toFixed(2)} kWh, carga final ${finalCharge.toFixed(2)} kWh (${finalPercent.toFixed(1)}%)`;
      chargeClass = 'status-value partial-charge';
    } else {
      chargeStatus = 'No hay energía solar suficiente para cargar';
      chargeClass = 'status-value no-charge';
    }
    
    const finalEl = document.getElementById('finalEstimate');
    if (finalEl) finalEl.textContent = `${energyAvailable.toFixed(2)} kWh`;
    
    const finalChargeEl = document.getElementById('estimatedFinalCharge');
    const chargeStatusEl = document.getElementById('chargeStatus');
    if (finalChargeEl) {
      finalChargeEl.textContent = `${finalCharge.toFixed(2)} kWh (${finalPercent.toFixed(1)}%)`;
      finalChargeEl.title = chargeStatus;
    }
    
    if (chargeStatusEl) {
      chargeStatusEl.textContent = chargeStatus;
      chargeStatusEl.className = chargeClass;
    }
    
    const surplusEl = document.getElementById('estimatedSurplus');
    if (surplusEl) surplusEl.textContent = `${surplus.toFixed(2)} kWh`;
    
    // Actualizar slider e input
    const levelSlider = document.getElementById('batteryLevel');
    const levelInput = document.getElementById('batteryLevelInput');
    if (levelSlider) levelSlider.value = this.batteryLevel;
    if (levelInput) levelInput.value = this.batteryLevel;
    
    return {
      currentCapacity,
      remainingPv,
      energyAvailable,
      addedEnergy,
      canFullyCharge,
      chargeStatus
    };
  }

  // Actualizar comparación producción
  updateComparison() {
    const difference = this.actualProduction - this.expectedProduction;
    const differenceElement = document.getElementById('productionDifference');
    const alertElement = document.getElementById('comparisonAlert');
    
    differenceElement.textContent = `${difference >= 0 ? '+' : ''}${difference.toFixed(2)} kWh`;
    
    // Clasificar diferencia
    if (Math.abs(difference) < 0.5) {
      // Diferencia pequeña (< 0.5 kWh)
      differenceElement.className = 'comparison-value';
      alertElement.style.display = 'none';
    } else if (difference > 0) {
      // Producción mayor de lo esperado
      differenceElement.className = 'comparison-value positive';
      alertElement.innerHTML = `
        <span class="alert-icon">✅</span>
        <span class="alert-message">Producción superior a lo esperado en ${difference.toFixed(2)} kWh</span>
      `;
      alertElement.style.display = 'flex';
      alertElement.style.backgroundColor = '#e6f4ea';
      alertElement.style.borderColor = '#34a853';
      alertElement.style.color = '#34a853';
    } else {
      // Producción menor de lo esperado
      differenceElement.className = 'comparison-value negative';
      alertElement.innerHTML = `
        <span class="alert-icon">⚠️</span>
        <span class="alert-message">Producción inferior a lo esperado en ${Math.abs(difference).toFixed(2)} kWh</span>
      `;
      alertElement.style.display = 'flex';
      alertElement.style.backgroundColor = '#fce8e6';
      alertElement.style.borderColor = '#ea4335';
      alertElement.style.color = '#ea4335';
    }
    
    // Actualizar valores
    document.getElementById('expectedProduction').textContent = `${this.expectedProduction.toFixed(2)} kWh`;
    document.getElementById('actualProduction').textContent = `${this.actualProduction.toFixed(2)} kWh`;
  }

  // Actualizar producción actual
  updateActualProduction(production) {
    this.actualProduction = production;
    this.updateComparison();
  }

  // Establecer producción esperada
  setExpectedProduction(production) {
    this.expectedProduction = production;
    this.updateComparison();
  }

  // Obtener recomendaciones de uso
  getUsageRecommendations(weatherData) {
    const recommendations = [];
    
    // Analizar pronóstico
    const todayForecast = weatherData.today;
    const tomorrowForecast = weatherData.tomorrow;
    
    // Recomendación basada en producción esperada
    if (todayForecast.totalEnergy < 2) {
      recommendations.push({
        type: 'warning',
        message: 'Baja producción solar esperada hoy. Considerar reducir consumo.'
      });
    }
    
    // Recomendación basada en pronóstico de mañana
    if (tomorrowForecast.totalEnergy > todayForecast.totalEnergy * 1.5) {
      recommendations.push({
        type: 'info',
        message: 'Alta producción solar esperada mañana. Planificar tareas energéticas para mañana.'
      });
    }
    
    // Recomendación basada en horas pico
    const peakHours = todayForecast.hourly
      .filter(h => h.irradiance > 800)
      .sort((a, b) => b.irradiance - a.irradiance)
      .slice(0, 3);
    
    if (peakHours.length > 0) {
      recommendations.push({
        type: 'success',
        message: `Horas de mayor producción: ${peakHours.map(h => `${h.hour}:00`).join(', ')}`
      });
    }
    
    return recommendations;
  }
}

// Crear instancia global del servicio solar
const solarService = new SolarService();

// Exportar para uso global
window.solarService = solarService;