// Interfaz de la herramienta de compatibilidad panel–estación portátil.
(function () {
  'use strict';

  const STORAGE_KEY = 'pladen_compat_input';
  const DEFAULTS = {
    'station-vpvMax': '60',
    'station-vpvMin': '11',
    'station-vmpptMax': '50',
    'station-ipvMax': '20',
    'station-ppvMax': '800',
    'station-controllerType': 'mppt',
    'station-currentPolicy': 'imp',
    'station-kVoltage': '1.10',
    'panel-voc': '49.5',
    'panel-vmp': '41.5',
    'panel-isc': '11.4',
    'panel-imp': '10.85',
    'panel-pnom': '450',
    'panel-alphaVoc': '-0.30',
    'panel-alphaVmp': '-0.40',
    'panel-alphaIsc': '0.05',
    'panel-alphaImp': '0.05',
    'panel-tmin': '5',
    'panel-tmaxAmbient': '35',
    'panel-tmaxCell': '',
    'array-ns': '1',
    'array-np': '1',
    'array-etaSys': '0.85'
  };

  const FIELD_CONFIG = [
    { id: 'station-vpvMax', key: 'vpvMax', section: 'station', label: 'Vpv máx', positive: true },
    { id: 'station-vpvMin', key: 'vpvMin', section: 'station', label: 'Vpv mín', positive: true },
    { id: 'station-vmpptMax', key: 'vmpptMax', section: 'station', label: 'Vmppt máx', optional: true, positive: true },
    { id: 'station-ipvMax', key: 'ipvMax', section: 'station', label: 'Ipv máx', positive: true },
    { id: 'station-ppvMax', key: 'ppvMax', section: 'station', label: 'Ppv máx', positive: true },
    { id: 'station-controllerType', key: 'controllerType', section: 'station', label: 'Tipo de controlador', select: true },
    { id: 'station-currentPolicy', key: 'currentPolicy', section: 'station', label: 'Política de corriente', select: true },
    { id: 'station-kVoltage', key: 'kVoltage', section: 'station', label: 'Margen k_V', select: true },
    { id: 'panel-voc', key: 'voc', section: 'panel', label: 'Voc', positive: true },
    { id: 'panel-vmp', key: 'vmp', section: 'panel', label: 'Vmp', positive: true },
    { id: 'panel-isc', key: 'isc', section: 'panel', label: 'Isc', positive: true },
    { id: 'panel-imp', key: 'imp', section: 'panel', label: 'Imp', positive: true },
    { id: 'panel-pnom', key: 'pnom', section: 'panel', label: 'Potencia nominal', positive: true },
    { id: 'panel-alphaVoc', key: 'alphaVoc', section: 'panel', label: 'αVoc', min: -5, max: 5 },
    { id: 'panel-alphaVmp', key: 'alphaVmp', section: 'panel', label: 'αVmp', min: -5, max: 5 },
    { id: 'panel-alphaIsc', key: 'alphaIsc', section: 'panel', label: 'αIsc', min: -5, max: 5 },
    { id: 'panel-alphaImp', key: 'alphaImp', section: 'panel', label: 'αImp', min: -5, max: 5 },
    { id: 'panel-tmin', key: 'tmin', section: 'panel', label: 'Temperatura mínima', min: -60, max: 60 },
    { id: 'panel-tmaxAmbient', key: 'tmaxAmbient', section: 'panel', label: 'Temperatura ambiente máxima', optional: true, min: -40, max: 70 },
    { id: 'panel-tmaxCell', key: 'tmaxCell', section: 'panel', label: 'Temperatura máxima de célula', optional: true, min: -40, max: 120 },
    { id: 'array-ns', key: 'ns', section: 'array', label: 'Ns', integer: true, min: 1, max: 200 },
    { id: 'array-np', key: 'np', section: 'array', label: 'Np', integer: true, min: 1, max: 200 },
    { id: 'array-etaSys', key: 'etaSys', section: 'array', label: 'η_sys', min: 0.1, max: 1 }
  ];

  const form = document.getElementById('compatForm');
  const formError = document.getElementById('formError');
  const resultPanel = document.getElementById('resultPanel');
  const importHint = document.getElementById('importHint');
  let saveTimer = null;

  function field(id) {
    return document.getElementById(id);
  }

  function getErrorEl(id) {
    return document.querySelector(`[data-error-for="${id}"]`);
  }

  function clearErrors() {
    FIELD_CONFIG.forEach(function (cfg) {
      const errEl = getErrorEl(cfg.id);
      const input = field(cfg.id);
      if (errEl) errEl.textContent = '';
      if (input) {
        input.classList.remove('invalid');
        input.removeAttribute('aria-invalid');
      }
    });
    formError.textContent = '';
  }

  function showError(id, message) {
    const errEl = getErrorEl(id);
    const input = field(id);
    if (errEl) errEl.textContent = message;
    if (input) {
      input.classList.add('invalid');
      input.setAttribute('aria-invalid', 'true');
    }
  }

  function parseValue(cfg, raw) {
    if (cfg.select) return raw;
    if (raw === '') return null;
    return Number(raw.replace(',', '.'));
  }

  function readRaw() {
    const raw = {};
    FIELD_CONFIG.forEach(function (cfg) {
      const input = field(cfg.id);
      raw[cfg.id] = input ? input.value : '';
    });
    return raw;
  }

  function buildInput(raw) {
    const input = {
      station: {},
      panel: {},
      array: {}
    };
    FIELD_CONFIG.forEach(function (cfg) {
      input[cfg.section][cfg.key] = parseValue(cfg, (raw[cfg.id] || '').trim());
    });
    return input;
  }

  function validateFields(raw) {
    let valid = true;
    FIELD_CONFIG.forEach(function (cfg) {
      const value = (raw[cfg.id] || '').trim();
      if (value === '') {
        if (!cfg.optional) {
          showError(cfg.id, 'Campo obligatorio.');
          valid = false;
        }
        return;
      }
      if (cfg.select) return;
      const n = Number(value.replace(',', '.'));
      if (!Number.isFinite(n)) {
        showError(cfg.id, 'Introduce un número válido.');
        valid = false;
        return;
      }
      if (cfg.positive && n <= 0) {
        showError(cfg.id, 'Debe ser mayor que 0.');
        valid = false;
        return;
      }
      if (cfg.integer && !Number.isInteger(n)) {
        showError(cfg.id, 'Debe ser un número entero.');
        valid = false;
        return;
      }
      if (cfg.min !== undefined && n < cfg.min) {
        showError(cfg.id, `Valor mínimo: ${cfg.min}.`);
        valid = false;
        return;
      }
      if (cfg.max !== undefined && n > cfg.max) {
        showError(cfg.id, `Valor máximo: ${cfg.max}.`);
        valid = false;
        return;
      }
    });
    return valid;
  }

  function validateCross(raw) {
    let valid = true;
    function num(id) {
      const v = (raw[id] || '').trim();
      if (v === '') return null;
      const n = Number(v.replace(',', '.'));
      return Number.isFinite(n) ? n : null;
    }

    const vpvMax = num('station-vpvMax');
    const vpvMin = num('station-vpvMin');
    const vmpptMax = num('station-vmpptMax');
    const voc = num('panel-voc');
    const vmp = num('panel-vmp');
    const isc = num('panel-isc');
    const imp = num('panel-imp');
    const tmin = num('panel-tmin');
    const tmaxAmbient = num('panel-tmaxAmbient');
    const tmaxCell = num('panel-tmaxCell');

    if (vpvMin !== null && vpvMax !== null && vpvMin > vpvMax) {
      showError('station-vpvMin', 'No puede ser mayor que Vpv máx.');
      showError('station-vpvMax', 'Debe ser mayor o igual que Vpv mín.');
      valid = false;
    }
    if (vmpptMax !== null && vpvMax !== null && vmpptMax > vpvMax) {
      showError('station-vmpptMax', 'No puede ser mayor que Vpv máx.');
      valid = false;
    }
    if (vmpptMax !== null && vpvMin !== null && vmpptMax < vpvMin) {
      showError('station-vmpptMax', 'No puede ser menor que Vpv mín.');
      valid = false;
    }
    if (vmp !== null && voc !== null && vmp > voc) {
      showError('panel-vmp', 'Vmp no puede ser mayor que Voc.');
      valid = false;
    }
    if (imp !== null && isc !== null && imp > isc) {
      showError('panel-imp', 'Imp no puede ser mayor que Isc.');
      valid = false;
    }
    if (tmaxCell === null) {
      if (tmaxAmbient === null) {
        const msg = 'Indica la temperatura ambiente máxima o la temperatura máxima de célula.';
        showError('panel-tmaxAmbient', msg);
        showError('panel-tmaxCell', msg);
        valid = false;
      } else if (tmin !== null && tmaxAmbient < tmin) {
        showError('panel-tmaxAmbient', 'No puede ser menor que la temperatura mínima.');
        valid = false;
      }
    } else if (tmin !== null && tmaxCell < tmin) {
      showError('panel-tmaxCell', 'No puede ser menor que la temperatura mínima.');
      valid = false;
    }
    return valid;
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

  function clearChildren(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function statusTitle(status) {
    if (status === 'ROJO') return 'No compatible';
    if (status === 'AMARILLO') return 'Compatible con condiciones';
    return 'Compatible';
  }

  function renderChecks(checks) {
    const body = document.getElementById('checksBody');
    clearChildren(body);
    checks.forEach(function (check) {
      const tr = document.createElement('tr');
      tr.className = `check-${check.status}`;

      const tdLabel = document.createElement('td');
      tdLabel.textContent = check.label;

      const tdValue = document.createElement('td');
      tdValue.textContent = fmt(check.value, check.unit, 2);

      const tdLimit = document.createElement('td');
      tdLimit.textContent = check.id === 'voltage_margin'
        ? `≥ ${formatNumber(check.limit, 2)} ${check.unit}`
        : `≤ ${fmt(check.limit, check.unit, 2)}`;

      const tdResult = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = `check-badge badge-${check.status}`;
      badge.textContent = check.status === 'ok' ? 'Cumple' : (check.status === 'warn' ? 'Atención' : 'Falla');
      tdResult.appendChild(badge);
      const detail = document.createElement('div');
      detail.className = 'check-detail';
      detail.textContent = check.detail;
      tdResult.appendChild(detail);

      tr.appendChild(tdLabel);
      tr.appendChild(tdValue);
      tr.appendChild(tdLimit);
      tr.appendChild(tdResult);
      body.appendChild(tr);
    });
  }

  function addValueRow(dl, label, value) {
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.textContent = value;
    dl.appendChild(dt);
    dl.appendChild(dd);
  }

  function renderValues(result) {
    const v = result.values;
    const dl = document.getElementById('valuesList');
    clearChildren(dl);

    addValueRow(dl, 'Temperatura de célula en calor', `${formatNumber(v.hotCellTemp, 1)} °C ${v.hotCellEstimated ? '(estimada: ambiente + 25 °C)' : '(dato directo)'}`);
    addValueRow(dl, 'Por panel — Voc en frío', fmt(v.panel.vocCold, 'V', 2));
    addValueRow(dl, 'Por panel — Vmp en caliente', fmt(v.panel.vmpHot, 'V', 2));
    addValueRow(dl, 'Por panel — Isc en caliente', fmt(v.panel.iscHot, 'A', 2));
    addValueRow(dl, 'Por panel — Imp en caliente', fmt(v.panel.impHot, 'A', 2));
    addValueRow(dl, `Arreglo — ${v.array.ns} en serie × ${v.array.np} en paralelo`, `Voc frío ${fmt(v.array.vocCold, 'V', 2)} · Vmp caliente ${fmt(v.array.vmpHot, 'V', 2)}`);
    addValueRow(dl, 'Arreglo — corriente', `Isc caliente ${fmt(v.array.iscHot, 'A', 2)} · Imp caliente ${fmt(v.array.impHot, 'A', 2)}`);
    addValueRow(dl, 'Potencia nominal del arreglo P_arr', fmt(v.array.pArr, 'W', 1));
    addValueRow(dl, 'Margen de tensión M_V', `${formatNumber(v.marginV, 3)} × (k_V configurado ${formatNumber(v.kVoltage, 2)} ×)`);
    addValueRow(dl, 'Corriente efectiva I_ef', fmt(v.iEf, 'A', 2));
    addValueRow(dl, 'Potencia efectiva P_ef', fmt(v.pEf, 'W', 1));
    addValueRow(dl, 'Potencia de carga estimada', fmt(v.estimatedChargePower, 'W', 1));
    addValueRow(dl, 'Utilización de potencia U_P', `${formatNumber(v.utilizationP * 100, 1)} %`);
    if (v.clippedPower > 0) {
      addValueRow(dl, 'Excedente de potencia recortado', fmt(v.clippedPower, 'W', 1));
    }
    addValueRow(dl, 'Rendimiento del sistema η_sys', formatNumber(v.etaSys, 2));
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
    card.classList.remove('status-green', 'status-yellow', 'status-red');
    const cls = result.status === 'VERDE' ? 'status-green' : (result.status === 'AMARILLO' ? 'status-yellow' : 'status-red');
    card.classList.add(cls);
    document.getElementById('statusBadge').textContent = result.status;
    document.getElementById('statusTitle').textContent = statusTitle(result.status);
    document.getElementById('statusSummary').textContent = result.summary;

    const v = result.values;
    document.getElementById('metricVocCold').textContent = fmt(v.array.vocCold, 'V', 2);
    document.getElementById('metricVmpHot').textContent = fmt(v.array.vmpHot, 'V', 2);
    document.getElementById('metricIef').textContent = fmt(v.iEf, 'A', 2);
    document.getElementById('metricCharge').textContent = fmt(v.estimatedChargePower, 'W', 1);
    document.getElementById('metricParr').textContent = fmt(v.array.pArr, 'W', 1);
    document.getElementById('metricUP').textContent = `${formatNumber(v.utilizationP * 100, 1)} %`;

    renderChecks(result.checks);
    renderValues(result);
    renderNotes(result.notes);
    resultPanel.hidden = false;
  }

  function saveRaw() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(readRaw()));
      } catch (error) {
        // Ignorar si localStorage no está disponible
      }
    }, 200);
  }

  function evaluate() {
    clearErrors();
    const raw = readRaw();
    saveRaw();

    if (!validateFields(raw)) {
      resultPanel.hidden = true;
      return;
    }
    if (!validateCross(raw)) {
      resultPanel.hidden = true;
      return;
    }

    try {
      const result = window.CompatCalc.calculateCompatibility(buildInput(raw));
      renderResult(result);
    } catch (error) {
      resultPanel.hidden = true;
      formError.textContent = error && error.message ? error.message : 'No se pudo calcular la compatibilidad.';
    }
  }

  function applyValues(values) {
    FIELD_CONFIG.forEach(function (cfg) {
      const input = field(cfg.id);
      if (!input) return;
      const value = values && Object.prototype.hasOwnProperty.call(values, cfg.id)
        ? values[cfg.id]
        : DEFAULTS[cfg.id];
      input.value = value === undefined || value === null ? '' : String(value);
    });
  }

  function loadSaved() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && typeof saved === 'object') {
        applyValues(saved);
        return;
      }
    } catch (error) {
      // Ignorar datos corruptos
    }
    applyValues(DEFAULTS);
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
      importHint.textContent = 'No se encontró configuración de PLADEN en este navegador. Configura tu panel en PLADEN o introduce los datos a mano.';
      return;
    }
    const pv = config.pv || {};
    const panel = config.panel || {};
    let power = Number(panel.power);
    if (!Number.isFinite(power) || power <= 0) {
      if (window.SolarComponents && pv.panelId) {
        const known = window.SolarComponents.getPanelById(pv.panelId);
        if (known) power = Number(known.power);
      }
    }
    const quantity = Math.max(1, parseInt(pv.quantity, 10) || 1);
    if (!Number.isFinite(power) || power <= 0) {
      importHint.textContent = 'Se encontró la cantidad de paneles, pero no su potencia nominal. Escribe Pnom manualmente.';
      field('array-ns').value = '1';
      field('array-np').value = String(quantity);
      evaluate();
      return;
    }
    field('panel-pnom').value = String(power);
    field('array-ns').value = '1';
    field('array-np').value = String(quantity);
    importHint.textContent = `Importado desde PLADEN: panel de ${formatNumber(power, 0)} W × ${quantity} (Ns = 1, Np = ${quantity}). Ajusta Ns y Np si los paneles están en serie o en una combinación mixta.`;
    evaluate();
  }

  function setup() {
    form.addEventListener('input', evaluate);
    form.addEventListener('change', evaluate);
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      evaluate();
    });
    document.getElementById('importPladen').addEventListener('click', importFromPladen);
    document.getElementById('resetForm').addEventListener('click', function () {
      applyValues(DEFAULTS);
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
