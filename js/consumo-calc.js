// Cálculo del presupuesto de consumo diario de energía.
// Módulo puro, reutilizable en navegador (window.ConsumoCalc) y Node.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ConsumoCalc = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STATUS = Object.freeze({
    GREEN: 'VERDE',
    YELLOW: 'AMARILLO',
    RED: 'ROJO',
    ESTIMATE: 'ESTIMACION'
  });
  const MAX_APPLIANCES = 50;
  const MIN_PV_MARGIN = 1.2; // 20 % de margen recomendado

  function isBlank(value) {
    return value === null || value === undefined || String(value).trim() === '';
  }

  function parseNumber(value) {
    if (isBlank(value)) return null;
    const normalized = typeof value === 'number'
      ? value
      : Number(String(value).trim().replace(',', '.'));
    return Number.isFinite(normalized) ? normalized : NaN;
  }

  function round(value, decimals) {
    const factor = Math.pow(10, decimals);
    return Math.round((value + Number.EPSILON) * factor) / factor;
  }

  function validateField(errors, key, value, options) {
    const opts = options || {};
    if (isBlank(value)) {
      if (opts.required !== false) errors[key] = 'Campo obligatorio.';
      return;
    }
    const n = parseNumber(value);
    if (Number.isNaN(n)) {
      errors[key] = 'Introduce un número válido.';
      return;
    }
    if (opts.integer && !Number.isInteger(n)) {
      errors[key] = 'Debe ser un número entero.';
      return;
    }
    if (opts.positive && n <= 0) {
      errors[key] = 'Debe ser mayor que 0.';
      return;
    }
    if (opts.nonNegative && n < 0) {
      errors[key] = 'No puede ser negativo.';
      return;
    }
    if (opts.min !== undefined && n < opts.min) {
      errors[key] = `Valor mínimo: ${opts.min}.`;
      return;
    }
    if (opts.max !== undefined && n > opts.max) {
      errors[key] = `Valor máximo: ${opts.max}.`;
    }
  }

  function applianceKey(appliance, index) {
    return appliance && appliance.id ? String(appliance.id) : `index-${index}`;
  }

  function validateBudgetInput(input) {
    const errors = {};
    if (!input || typeof input !== 'object') {
      errors.general = 'Faltan datos de entrada.';
      return errors;
    }

    const appliances = Array.isArray(input.appliances) ? input.appliances : [];
    if (appliances.length === 0) {
      errors.appliances = 'Agrega al menos un equipo.';
    } else if (appliances.length > MAX_APPLIANCES) {
      errors.appliances = `Máximo ${MAX_APPLIANCES} equipos.`;
    }

    appliances.forEach(function (appliance, index) {
      const key = applianceKey(appliance, index);
      const item = appliance && typeof appliance === 'object' ? appliance : {};
      if (isBlank(item.name)) {
        errors[`eq.${key}.name`] = 'Indica un nombre.';
      } else if (String(item.name).trim().length > 60) {
        errors[`eq.${key}.name`] = 'Máximo 60 caracteres.';
      }
      validateField(errors, `eq.${key}.watts`, item.watts, {
        required: true,
        positive: true,
        max: 50000
      });
      validateField(errors, `eq.${key}.quantity`, item.quantity, {
        required: true,
        integer: true,
        positive: true,
        max: 100
      });
      validateField(errors, `eq.${key}.hours`, item.hours, {
        required: true,
        nonNegative: true,
        max: 24
      });
      validateField(errors, `eq.${key}.surgeFactor`, item.surgeFactor, {
        required: true,
        min: 1,
        max: 10
      });
    });

    const params = input.params && typeof input.params === 'object' ? input.params : {};
    validateField(errors, 'daysAutonomy', params.daysAutonomy, {
      required: true,
      positive: true,
      max: 365
    });
    validateField(errors, 'dod', params.dod, {
      required: true,
      positive: true,
      max: 1
    });
    validateField(errors, 'batteryVoltage', params.batteryVoltage, {
      required: true,
      positive: true,
      max: 1000
    });
    validateField(errors, 'etaSys', params.etaSys, {
      required: true,
      min: 0.1,
      max: 1
    });
    validateField(errors, 'psh', params.psh, {
      required: true,
      min: 0.1,
      max: 24
    });
    validateField(errors, 'panelW', params.panelW, {
      required: true,
      positive: true,
      max: 50000
    });
    validateField(errors, 'currentBatteryKWh', params.currentBatteryKWh, {
      required: false,
      nonNegative: true,
      max: 1000
    });
    validateField(errors, 'currentPvW', params.currentPvW, {
      required: false,
      nonNegative: true,
      max: 1000000
    });

    return errors;
  }

  function firstError(errors) {
    const keys = Object.keys(errors);
    return keys.length ? errors[keys[0]] : null;
  }

  function normalizeAppliance(appliance, index) {
    return {
      id: applianceKey(appliance, index),
      name: String(appliance.name).trim(),
      watts: parseNumber(appliance.watts),
      quantity: parseNumber(appliance.quantity),
      hours: parseNumber(appliance.hours),
      surgeFactor: parseNumber(appliance.surgeFactor)
    };
  }

  function normalizeParams(params) {
    return {
      daysAutonomy: parseNumber(params.daysAutonomy),
      dod: parseNumber(params.dod),
      batteryVoltage: parseNumber(params.batteryVoltage),
      etaSys: parseNumber(params.etaSys),
      psh: parseNumber(params.psh),
      panelW: parseNumber(params.panelW),
      currentBatteryKWh: isBlank(params.currentBatteryKWh)
        ? null
        : parseNumber(params.currentBatteryKWh),
      currentPvW: isBlank(params.currentPvW) ? null : parseNumber(params.currentPvW)
    };
  }

  function calculateBudget(input) {
    const errors = validateBudgetInput(input);
    if (firstError(errors)) {
      throw new Error(firstError(errors));
    }

    const params = normalizeParams(input.params || {});
    const appliances = input.appliances.map(function (raw, index) {
      const item = normalizeAppliance(raw, index);
      const energyKwh = (item.watts * item.quantity * item.hours) / 1000;
      const peakW = item.watts * item.quantity;
      const startupExtraW = peakW * (item.surgeFactor - 1);
      return {
        id: item.id,
        name: item.name,
        watts: item.watts,
        quantity: item.quantity,
        hours: item.hours,
        surgeFactor: item.surgeFactor,
        energyKwh: energyKwh,
        sharePct: 0,
        peakW: peakW,
        startupExtraW: startupExtraW
      };
    });

    let dailyKwh = 0;
    let installedW = 0;
    let maxStartupExtraW = 0;
    appliances.forEach(function (item) {
      dailyKwh += item.energyKwh;
      installedW += item.peakW;
      if (item.startupExtraW > maxStartupExtraW) {
        maxStartupExtraW = item.startupExtraW;
      }
    });
    appliances.forEach(function (item) {
      item.sharePct = dailyKwh > 0 ? (item.energyKwh / dailyKwh) * 100 : 0;
    });

    const monthlyKwh = dailyKwh * 30.4;
    const surgeW = installedW + maxStartupExtraW;

    const usableBatteryKwh = dailyKwh * params.daysAutonomy;
    const nominalBatteryKwh = usableBatteryKwh / params.dod;
    const capacityAh = (nominalBatteryKwh * 1000) / params.batteryVoltage;

    const pvRequiredW = dailyKwh / (params.psh * params.etaSys) * 1000;
    const panelsNeeded = pvRequiredW > 0
      ? Math.max(0, Math.ceil((pvRequiredW - 1e-9) / params.panelW))
      : 0;
    const pvInstalledW = panelsNeeded * params.panelW;

    const hasBattery = params.currentBatteryKWh !== null;
    const hasPv = params.currentPvW !== null;
    const batteryCovered = hasBattery
      ? (nominalBatteryKwh <= 0 || params.currentBatteryKWh >= nominalBatteryKwh - 1e-9)
      : null;
    const pvCovered = hasPv
      ? (pvRequiredW <= 0 || params.currentPvW >= pvRequiredW - 1e-9)
      : null;
    const batteryRatio = hasBattery && nominalBatteryKwh > 0
      ? params.currentBatteryKWh / nominalBatteryKwh
      : null;
    const pvRatio = hasPv && pvRequiredW > 0
      ? params.currentPvW / pvRequiredW
      : null;

    let status = STATUS.ESTIMATE;
    let summary = 'Completa la configuración actual para comparar, o usa los valores recomendados.';
    if (hasBattery || hasPv) {
      const batteryShort = hasBattery && !batteryCovered;
      const pvShort = hasPv && !pvCovered;
      if (batteryShort || pvShort) {
        status = STATUS.RED;
        if (batteryShort && pvShort) {
          summary = 'La batería y la potencia FV actuales no cubren el consumo estimado.';
        } else if (batteryShort) {
          summary = 'La batería actual no alcanza la capacidad recomendada.';
        } else {
          summary = 'La potencia FV actual no alcanza la potencia requerida.';
        }
      } else {
        const lowMargin = (batteryRatio !== null && batteryRatio < MIN_PV_MARGIN)
          || (pvRatio !== null && pvRatio < MIN_PV_MARGIN);
        if (lowMargin) {
          status = STATUS.YELLOW;
          summary = 'La configuración actual cubre el consumo, pero con margen menor al 20 %.';
        } else {
          status = STATUS.GREEN;
          summary = 'La configuración actual cubre el consumo con margen suficiente.';
        }
      }
    }

    const notes = [];
    if (dailyKwh <= 0) {
      notes.push({
        type: 'warn',
        text: 'El consumo diario es 0. Revisa las horas de uso de los equipos.'
      });
    } else if (dailyKwh > 10) {
      notes.push({
        type: 'warn',
        text: `Consumo diario alto (${round(dailyKwh, 1)} kWh/día). Revisa equipos y horas de uso.`
      });
    }

    const allDay = appliances.some(function (item) { return item.hours === 24; });
    if (allDay) {
      notes.push({
        type: 'info',
        text: 'Hay equipos indicados como 24 h/día. Verifica que su consumo sea realmente continuo.'
      });
    }

    notes.push({
      type: 'info',
      text: `La potencia pico (${round(installedW, 1)} W) suma todos los equipos encendidos a la vez; es un valor conservador.`
    });

    if (maxStartupExtraW > 0) {
      notes.push({
        type: 'info',
        text: `Pico de arranque estimado: ${round(surgeW, 1)} W, con ${round(maxStartupExtraW, 1)} W adicionales del equipo con mayor factor de arranque.`
      });
    }

    notes.push({
      type: 'info',
      text: `Batería recomendada: ${round(nominalBatteryKwh, 2)} kWh nominales (${round(usableBatteryKwh, 2)} kWh útiles) a ${params.batteryVoltage} V ≈ ${round(capacityAh, 1)} Ah.`
    });
    notes.push({
      type: 'info',
      text: `FV requerida: ${round(pvRequiredW, 1)} W; ${panelsNeeded} panel(es) de ${params.panelW} W = ${round(pvInstalledW, 1)} W instalados.`
    });

    if (hasBattery) {
      if (!batteryCovered) {
        notes.push({
          type: 'fail',
          text: `Batería actual (${params.currentBatteryKWh} kWh) menor que la recomendada (${round(nominalBatteryKwh, 2)} kWh).`
        });
      } else if (batteryRatio !== null && batteryRatio < MIN_PV_MARGIN) {
        notes.push({
          type: 'warn',
          text: `Batería actual con margen del ${round(batteryRatio * 100, 1)} %; se recomienda al menos 120 %.`
        });
      }
    }

    if (hasPv) {
      if (!pvCovered) {
        notes.push({
          type: 'fail',
          text: `FV actual (${params.currentPvW} W) menor que la requerida (${round(pvRequiredW, 1)} W).`
        });
      } else if (pvRatio !== null && pvRatio < MIN_PV_MARGIN) {
        notes.push({
          type: 'warn',
          text: `FV actual con margen del ${round(pvRatio * 100, 1)} %; se recomienda al menos 120 %.`
        });
      }
    }

    notes.push({
      type: 'manual',
      text: 'Estimación orientativa. Ajusta al consumo real medido y verifica batería, inversor y regulador con sus manuales.'
    });

    return {
      status: status,
      summary: summary,
      appliances: appliances,
      totals: {
        dailyKwh: round(dailyKwh, 3),
        monthlyKwh: round(monthlyKwh, 2),
        installedW: round(installedW, 1),
        peakW: round(installedW, 1),
        surgeW: round(surgeW, 1),
        startupExtraW: round(maxStartupExtraW, 1)
      },
      battery: {
        usableKwh: round(usableBatteryKwh, 3),
        nominalKwh: round(nominalBatteryKwh, 3),
        capacityAh: round(capacityAh, 1),
        voltage: params.batteryVoltage,
        dod: params.dod,
        daysAutonomy: params.daysAutonomy
      },
      pv: {
        requiredW: round(pvRequiredW, 1),
        requiredKw: round(pvRequiredW / 1000, 3),
        panelW: params.panelW,
        panelsNeeded: panelsNeeded,
        installedW: round(pvInstalledW, 1)
      },
      params: params,
      comparison: {
        hasBattery: hasBattery,
        hasPv: hasPv,
        batteryCovered: batteryCovered,
        pvCovered: pvCovered,
        batteryRatio: batteryRatio,
        pvRatio: pvRatio,
        minMargin: MIN_PV_MARGIN
      },
      notes: notes
    };
  }

  return {
    STATUS: STATUS,
    MAX_APPLIANCES: MAX_APPLIANCES,
    validateBudgetInput: validateBudgetInput,
    calculateBudget: calculateBudget,
    round: round
  };
});
