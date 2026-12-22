// Interfaz de la herramienta de presupuesto de consumo diario.
(function () {
  'use strict';

  const STORAGE_KEY = 'pladen_consumo_input_v1';
  const PARAM_KEYS = [
    'daysAutonomy',
    'dod',
    'batteryVoltage',
    'etaSys',
    'psh',
    'panelW',
    'currentBatteryKWh',
    'currentPvW'
  ];
  const DEFAULT_PARAMS = {
    daysAutonomy: '1',
    dod: '0.8',
    batteryVoltage: '24',
    etaSys: '0.82',
    psh: '4.5',
    panelW: '500',
    currentBatteryKWh: '1',
    currentPvW: '500'
  };
  const DEFAULT_APPLIANCES = [
    { name: 'Nevera', watts: '60', quantity: '1', hours: '8', surgeFactor: '3' },
    { name: 'Bombilla LED', watts: '9', quantity: '3', hours: '5', surgeFactor: '1' },
    { name: 'Portátil', watts: '65', quantity: '1', hours: '4', surgeFactor: '1' },
    { name: 'Móvil', watts: '10', quantity: '2', hours: '2', surgeFactor: '1' },
    { name: 'Router', watts: '10', quantity: '1', hours: '24', surgeFactor: '1' }
  ];
  const PRESETS = {
    nevera: { name: 'Nevera', watts: '60', quantity: '1', hours: '8', surgeFactor: '3' },
    bombilla: { name: 'Bombilla LED', watts: '9', quantity: '1', hours: '5', surgeFactor: '1' },
    portatil: { name: 'Portátil', watts: '65', quantity: '1', hours: '4', surgeFactor: '1' },
    movil: { name: 'Móvil', watts: '10', quantity: '1', hours: '2', surgeFactor: '1' },
    router: { name: 'Router', watts: '10', quantity: '1', hours: '24', surgeFactor: '1' },
    ventilador: { name: 'Ventilador', watts: '45', quantity: '1', hours: '6', surgeFactor: '1.5' },
    tv: { name: 'TV', watts: '80', quantity: '1', hours: '4', surgeFactor: '1' },
    cpap: { name: 'CPAP', watts: '40', quantity: '1', hours: '8', surgeFactor: '1' },
    taladro: { name: 'Taladro', watts: '700', quantity: '1', hours: '0.25', surgeFactor: '3' }
  };

  let idCounter = 0;
  let saveTimer = null;

  const form = document.getElementById('consumoForm');
  const appliancesList = document.getElementById('appliancesList');
  const appliancesError = document.getElementById('appliancesError');
  const importHint = document.getElementById('importHint');
  const resultPanel = document.getElementById('resultPanel');
  const formError = document.getElementById('formError');

  function field(id) {
    return document.getElementById(id);
  }

  function makeId() {
    idCounter += 1;
    return `eq-${Date.now().toString(36)}-${idCounter.toString(36)}`;
  }

  function clearChildren(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function formatNumber(value, decimals) {
    const d = decimals === undefined ? 2 : decimals;
    return Number(value).toLocaleString('es-ES', {
      minimumFractionDigits: 0,
      maximumFractionDigits: d
    });
  }

  function fmt(value, unit, decimals) {
    return `${formatNumber(value, decimals)}${unit ? ' ' + unit : ''}`;
  }

  function copyDefaultAppliances() {
    return DEFAULT_APPLIANCES.map(function (item) {
      return {
        id: makeId(),
        name: item.name,
        watts: item.watts,
        quantity: item.quantity,
        hours: item.hours,
        surgeFactor: item.surgeFactor
      };
    });
  }

  function defaultModel() {
    return {
      version: 1,
      appliances: copyDefaultAppliances(),
      params: Object.assign({}, DEFAULT_PARAMS)
    };
  }

  function createField(labelText, input, errorField) {
    const wrap = document.createElement('div');
    wrap.className = 'field';
    const label = document.createElement('label');
    label.htmlFor = input.id;
    label.textContent = labelText;
    const error = document.createElement('p');
    error.className = 'field-error';
    error.dataset.errorFor = errorField;
    wrap.appendChild(label);
    wrap.appendChild(input);
    wrap.appendChild(error);
    return wrap;
  }

  function createInput(id, type, fieldName, value, attrs) {
    const input = document.createElement('input');
    input.id = id;
    input.type = type;
    input.dataset.field = fieldName;
    input.value = value === undefined || value === null ? '' : String(value);
    Object.keys(attrs || {}).forEach(function (name) {
      input.setAttribute(name, attrs[name]);
    });
    return input;
  }

  function createRow(appliance) {
    const item = appliance || {};
    const id = item.id ? String(item.id) : makeId();
    const row = document.createElement('div');
    row.className = 'appliance-row';
    row.dataset.id = id;

    const fields = document.createElement('div');
    fields.className = 'appliance-fields';

    fields.appendChild(createField(
      'Equipo',
      createInput(`ap-${id}-name`, 'text', 'name', item.name, { maxlength: '60', autocomplete: 'off' }),
      'name'
    ));
    fields.appendChild(createField(
      'Potencia (W)',
      createInput(`ap-${id}-watts`, 'number', 'watts', item.watts, { step: '0.1', min: '0', max: '50000' }),
      'watts'
    ));
    fields.appendChild(createField(
      'Cantidad',
      createInput(`ap-${id}-quantity`, 'number', 'quantity', item.quantity === undefined ? '1' : item.quantity, { step: '1', min: '1', max: '100' }),
      'quantity'
    ));
    fields.appendChild(createField(
      'Horas/día',
      createInput(`ap-${id}-hours`, 'number', 'hours', item.hours, { step: '0.1', min: '0', max: '24' }),
      'hours'
    ));
    fields.appendChild(createField(
      'Factor arranque',
      createInput(`ap-${id}-surgeFactor`, 'number', 'surgeFactor', item.surgeFactor === undefined ? '1' : item.surgeFactor, { step: '0.1', min: '1', max: '10' }),
      'surgeFactor'
    ));

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn-remove';
    removeBtn.textContent = 'Eliminar';
    removeBtn.setAttribute('aria-label', `Eliminar ${item.name || 'equipo'}`);

    fields.appendChild(removeBtn);
    row.appendChild(fields);
    return row;
  }

  function appendRow(appliance) {
    const row = createRow(appliance);
    appliancesList.appendChild(row);
    return row;
  }

  function readModel() {
    const appliances = [];
    const rows = appliancesList.querySelectorAll('.appliance-row');
    rows.forEach(function (row) {
      const value = function (name) {
        const input = row.querySelector(`[data-field="${name}"]`);
        return input ? input.value : '';
      };
      appliances.push({
        id: row.dataset.id,
        name: value('name').trim(),
        watts: value('watts'),
        quantity: value('quantity'),
        hours: value('hours'),
        surgeFactor: value('surgeFactor')
      });
    });

    const params = {};
    PARAM_KEYS.forEach(function (key) {
      const input = field(`param-${key}`);
      params[key] = input ? input.value : '';
    });

    return { version: 1, appliances: appliances, params: params };
  }

  function normalizeSaved(saved) {
    if (!saved || typeof saved !== 'object' || !Array.isArray(saved.appliances)) {
      return null;
    }
    const seen = new Set();
    const appliances = saved.appliances.slice(0, 50).map(function (raw) {
      const item = raw && typeof raw === 'object' ? raw : {};
      let id = item.id ? String(item.id).replace(/[^a-zA-Z0-9_-]/g, '') : '';
      if (!id || seen.has(id)) id = makeId();
      seen.add(id);
      function text(value, fallback) {
        return value === undefined || value === null ? fallback : String(value);
      }
      return {
        id: id,
        name: text(item.name, ''),
        watts: text(item.watts, ''),
        quantity: text(item.quantity, '1'),
        hours: text(item.hours, ''),
        surgeFactor: text(item.surgeFactor, '1')
      };
    });
    const savedParams = saved.params && typeof saved.params === 'object' ? saved.params : {};
    const params = {};
    PARAM_KEYS.forEach(function (key) {
      params[key] = savedParams[key] === undefined || savedParams[key] === null
        ? DEFAULT_PARAMS[key]
        : String(savedParams[key]);
    });
    return { version: 1, appliances: appliances, params: params };
  }

  function applyModel(model) {
    clearChildren(appliancesList);
    model.appliances.forEach(function (item) {
      appendRow(item);
    });
    PARAM_KEYS.forEach(function (key) {
      const input = field(`param-${key}`);
      if (input) {
        input.value = model.params[key] === undefined || model.params[key] === null
          ? ''
          : String(model.params[key]);
      }
    });
  }

  function saveModel(model) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(model));
      } catch (error) {
        // Ignorar si localStorage no está disponible
      }
    }, 200);
  }

  function loadSaved() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      const normalized = normalizeSaved(saved);
      if (normalized) {
        applyModel(normalized);
        return;
      }
    } catch (error) {
      // Ignorar datos corruptos
    }
    applyModel(defaultModel());
  }

  function clearErrors() {
    form.querySelectorAll('.field-error').forEach(function (el) {
      el.textContent = '';
    });
    form.querySelectorAll('input.invalid').forEach(function (input) {
      input.classList.remove('invalid');
      input.removeAttribute('aria-invalid');
    });
    formError.textContent = '';
  }

  function showError(key, message) {
    if (key === 'appliances') {
      appliancesError.textContent = message;
      return;
    }
    if (key.indexOf('eq.') === 0) {
      const parts = key.split('.');
      const id = parts[1];
      const errorField = parts[2];
      const rows = appliancesList.querySelectorAll('.appliance-row');
      let targetRow = null;
      rows.forEach(function (row) {
        if (row.dataset.id === id) targetRow = row;
      });
      if (!targetRow) return;
      const errorEl = targetRow.querySelector(`[data-error-for="${errorField}"]`);
      if (errorEl) errorEl.textContent = message;
      const input = targetRow.querySelector(`[data-field="${errorField}"]`);
      if (input) {
        input.classList.add('invalid');
        input.setAttribute('aria-invalid', 'true');
      }
      return;
    }
    const input = field(`param-${key}`);
    const errorEl = form.querySelector(`[data-error-for="${key}"]`);
    if (errorEl) errorEl.textContent = message;
    if (input) {
      input.classList.add('invalid');
      input.setAttribute('aria-invalid', 'true');
    }
  }

  function statusClass(status) {
    if (status === 'VERDE') return 'status-green';
    if (status === 'AMARILLO') return 'status-yellow';
    if (status === 'ROJO') return 'status-red';
    return 'status-neutral';
  }

  function statusTitle(status) {
    if (status === 'VERDE') return 'Configuración suficiente';
    if (status === 'AMARILLO') return 'Cumple con poco margen';
    if (status === 'ROJO') return 'Configuración insuficiente';
    return 'Dimensionamiento estimado';
  }

  function addValueRow(dl, label, value) {
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.textContent = value;
    dl.appendChild(dt);
    dl.appendChild(dd);
  }

  function addTableCell(tr, value) {
    const td = document.createElement('td');
    td.textContent = value;
    tr.appendChild(td);
  }

  function renderAppliances(appliances) {
    const body = document.getElementById('appliancesBody');
    clearChildren(body);
    appliances.forEach(function (item) {
      const tr = document.createElement('tr');
      addTableCell(tr, item.name);
      addTableCell(tr, formatNumber(item.quantity, 0));
      addTableCell(tr, formatNumber(item.watts, 1));
      addTableCell(tr, formatNumber(item.hours, 2));
      addTableCell(tr, formatNumber(item.surgeFactor, 1));
      addTableCell(tr, formatNumber(item.energyKwh, 3));
      addTableCell(tr, `${formatNumber(item.sharePct, 1)} %`);
      body.appendChild(tr);
    });
  }

  function renderValues(result) {
    const dl = document.getElementById('valuesList');
    clearChildren(dl);
    const p = result.params;
    const b = result.battery;
    const pv = result.pv;
    const c = result.comparison;

    addValueRow(dl, 'Energía útil necesaria', fmt(b.usableKwh, 'kWh', 2));
    addValueRow(dl, 'Batería nominal recomendada', fmt(b.nominalKwh, 'kWh', 2));
    addValueRow(dl, `Banco a ${formatNumber(b.voltage, 1)} V`, fmt(b.capacityAh, 'Ah', 1));
    addValueRow(dl, 'Potencia FV requerida', `${fmt(pv.requiredW, 'W', 1)} (${fmt(pv.requiredKw, 'kW', 2)})`);
    addValueRow(dl, 'Paneles necesarios', `${pv.panelsNeeded} × ${fmt(pv.panelW, 'W', 0)} = ${fmt(pv.installedW, 'W', 0)}`);
    if (c.hasBattery) {
      const ratio = c.batteryRatio === null ? '—' : `${formatNumber(c.batteryRatio * 100, 0)} %`;
      addValueRow(dl, 'Batería actual vs recomendada', `${fmt(p.currentBatteryKWh, 'kWh', 2)} / ${fmt(b.nominalKwh, 'kWh', 2)} (${ratio})`);
    }
    if (c.hasPv) {
      const ratio = c.pvRatio === null ? '—' : `${formatNumber(c.pvRatio * 100, 0)} %`;
      addValueRow(dl, 'FV actual vs requerida', `${fmt(p.currentPvW, 'W', 0)} / ${fmt(pv.requiredW, 'W', 1)} (${ratio})`);
    }
    addValueRow(dl, 'Parámetros', `DoD ${formatNumber(b.dod, 2)} · η_sys ${formatNumber(p.etaSys, 2)} · PSH ${formatNumber(p.psh, 1)} h · autonomía ${formatNumber(b.daysAutonomy, 1)} días`);
    addValueRow(dl, 'Potencia pico y arranque', `${fmt(result.totals.peakW, 'W', 1)} · arranque ${fmt(result.totals.surgeW, 'W', 1)}`);
  }

  function renderNotes(notes) {
    const list = document.getElementById('notesList');
    clearChildren(list);
    notes.forEach(function (note) {
      const li = document.createElement('li');
      li.className = `note-${note.type}`;
      li.textContent = note.text;
      list.appendChild(li);
    });
  }

  function renderResult(result) {
    const card = document.getElementById('statusCard');
    card.classList.remove('status-green', 'status-yellow', 'status-red', 'status-neutral');
    card.classList.add(statusClass(result.status));
    document.getElementById('statusBadge').textContent = result.status === 'ESTIMACION'
      ? 'ESTIMACIÓN'
      : result.status;
    document.getElementById('statusTitle').textContent = statusTitle(result.status);
    document.getElementById('statusSummary').textContent = result.summary;

    const totals = result.totals;
    const battery = result.battery;
    const pv = result.pv;
    document.getElementById('metricDaily').textContent = fmt(totals.dailyKwh, 'kWh', 2);
    document.getElementById('metricMonthly').textContent = fmt(totals.monthlyKwh, 'kWh', 2);
    document.getElementById('metricBattery').textContent = fmt(battery.nominalKwh, 'kWh', 2);
    document.getElementById('metricAh').textContent = fmt(battery.capacityAh, 'Ah', 1);
    document.getElementById('metricPv').textContent = fmt(pv.requiredW, 'W', 0);
    document.getElementById('metricPanels').textContent = `${pv.panelsNeeded} × ${formatNumber(pv.panelW, 0)} W`;
    document.getElementById('metricPeak').textContent = fmt(totals.peakW, 'W', 0);
    document.getElementById('metricSurge').textContent = fmt(totals.surgeW, 'W', 0);

    renderAppliances(result.appliances);
    renderValues(result);
    renderNotes(result.notes);
    resultPanel.hidden = false;
  }

  function evaluate() {
    const model = readModel();
    saveModel(model);
    clearErrors();
    const errors = window.ConsumoCalc.validateBudgetInput(model);
    const keys = Object.keys(errors);
    if (keys.length) {
      keys.forEach(function (key) {
        showError(key, errors[key]);
      });
      resultPanel.hidden = true;
      return;
    }
    try {
      const result = window.ConsumoCalc.calculateBudget(model);
      renderResult(result);
    } catch (error) {
      resultPanel.hidden = true;
      formError.textContent = error && error.message
        ? error.message
        : 'No se pudo calcular el presupuesto de consumo.';
    }
  }

  function readPladenFromIndexedDb() {
    return new Promise(function (resolve) {
      if (!('indexedDB' in window) || typeof indexedDB.databases !== 'function') {
        resolve(null);
        return;
      }
      indexedDB.databases().then(function (dbs) {
        const exists = (dbs || []).some(function (db) { return db.name === 'pladenDB'; });
        if (!exists) {
          resolve(null);
          return;
        }
        const request = indexedDB.open('pladenDB');
        request.onerror = function () { resolve(null); };
        request.onsuccess = function () {
          const db = request.result;
          if (!db.objectStoreNames.contains('systemConfig')) {
            db.close();
            resolve(null);
            return;
          }
          try {
            const tx = db.transaction('systemConfig', 'readonly');
            const store = tx.objectStore('systemConfig');
            const getAll = store.getAll();
            getAll.onsuccess = function () {
              db.close();
              const configs = getAll.result || [];
              resolve(configs.length > 0 ? configs[0] : null);
            };
            getAll.onerror = function () {
              db.close();
              resolve(null);
            };
          } catch (error) {
            db.close();
            resolve(null);
          }
        };
      }).catch(function () { resolve(null); });
    });
  }

  function readPladenFallback() {
    try {
      const pv = JSON.parse(localStorage.getItem('pladen_pv_config') || 'null');
      if (!pv || typeof pv !== 'object') return null;
      let power = null;
      if (window.SolarComponents && pv.panelId && pv.panelId !== 'custom-panel') {
        const panel = window.SolarComponents.getPanelById(pv.panelId);
        if (panel && panel.power) power = panel.power;
      }
      return {
        panel: power ? { power: power } : null,
        pv: pv
      };
    } catch (error) {
      return null;
    }
  }

  async function importFromPladen() {
    importHint.textContent = 'Buscando configuración guardada de PLADEN...';
    let config = await readPladenFromIndexedDb();
    if (!config) config = readPladenFallback();
    if (!config) {
      importHint.textContent = 'No se encontró configuración de PLADEN en este navegador. Configura tu sistema en PLADEN o introduce los datos a mano.';
      return;
    }

    const pv = config.pv || {};
    const panel = config.panel || {};
    let power = Number(panel.power);
    if (!Number.isFinite(power) || power <= 0) {
      power = null;
      if (window.SolarComponents && pv.panelId) {
        const known = window.SolarComponents.getPanelById(pv.panelId);
        if (known && Number(known.power) > 0) power = Number(known.power);
      }
    }
    const quantity = Math.max(1, parseInt(pv.quantity, 10) || 1);
    const imported = [];

    if (power) {
      field('param-panelW').value = String(power);
      field('param-currentPvW').value = String(power * quantity);
      imported.push(`panel ${formatNumber(power, 0)} W × ${quantity}`);
    }

    const battery = config.battery || {};
    const batteryCapacity = Number(battery.capacity);
    if (Number.isFinite(batteryCapacity) && batteryCapacity > 0) {
      field('param-currentBatteryKWh').value = String(batteryCapacity);
      imported.push(`batería ${formatNumber(batteryCapacity, 2)} kWh`);
    }

    const eta = Number(pv.performanceFactor);
    if (Number.isFinite(eta) && eta >= 0.1 && eta <= 1) {
      field('param-etaSys').value = String(eta);
      imported.push(`η_sys ${formatNumber(eta, 2)}`);
    }

    if (!imported.length) {
      importHint.textContent = 'Se encontró la configuración de PLADEN, pero no tiene panel, batería ni rendimiento utilizables. Introduce los datos a mano.';
      return;
    }

    importHint.textContent = `Importado desde PLADEN: ${imported.join(' · ')}. Revisa los datos y añade tus equipos.`;
    evaluate();
  }

  function setup() {
    form.addEventListener('input', evaluate);
    form.addEventListener('change', evaluate);
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      evaluate();
    });

    document.getElementById('addAppliance').addEventListener('click', function () {
      const row = appendRow({
        name: '',
        watts: '',
        quantity: '1',
        hours: '',
        surgeFactor: '1'
      });
      evaluate();
      const nameInput = row.querySelector('[data-field="name"]');
      if (nameInput) nameInput.focus();
    });

    document.getElementById('addPreset').addEventListener('click', function () {
      const presetKey = document.getElementById('presetSelect').value;
      const preset = PRESETS[presetKey] || PRESETS.nevera;
      appendRow(Object.assign({}, preset));
      evaluate();
    });

    appliancesList.addEventListener('click', function (event) {
      const button = event.target.closest('.btn-remove');
      if (!button) return;
      const row = button.closest('.appliance-row');
      if (row) row.remove();
      evaluate();
    });

    document.getElementById('importPladen').addEventListener('click', importFromPladen);
    document.getElementById('resetForm').addEventListener('click', function () {
      applyModel(defaultModel());
      importHint.textContent = '';
      evaluate();
    });

    loadSaved();
    evaluate();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup);
  } else {
    setup();
  }
})();
