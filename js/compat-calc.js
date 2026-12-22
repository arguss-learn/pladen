// Cálculo de compatibilidad entre panel(es) solares y estación portátil.
// Módulo puro, reutilizable en navegador (window.CompatCalc) y Node.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CompatCalc = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const HOT_CELL_OFFSET = 25; // °C sobre la temperatura ambiente máxima
  const SMALL_PANEL_RATIO = 0.5; // P_arr < 50% de Ppv_max se considera panel pequeño
  const STATUS = Object.freeze({
    GREEN: 'VERDE',
    YELLOW: 'AMARILLO',
    RED: 'ROJO'
  });
  const CURRENT_POLICIES = ['imp', 'isc', 'limit'];
  const CONTROLLER_TYPES = ['mppt', 'pwm'];

  function fail(message) {
    throw new Error(message);
  }

  function toNumber(value, label, options) {
    const opts = options || {};
    if (value === null || value === undefined || value === '') {
      fail(`El campo "${label}" es obligatorio.`);
    }
    const n = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
    if (!Number.isFinite(n)) fail(`El campo "${label}" debe ser un número válido.`);
    if (opts.integer && !Number.isInteger(n)) fail(`El campo "${label}" debe ser un número entero.`);
    if (opts.positive && n <= 0) fail(`El campo "${label}" debe ser mayor que 0.`);
    if (opts.nonNegative && n < 0) fail(`El campo "${label}" no puede ser negativo.`);
    if (opts.min !== undefined && n < opts.min) fail(`El campo "${label}" debe ser mayor o igual que ${opts.min}.`);
    if (opts.max !== undefined && n > opts.max) fail(`El campo "${label}" debe ser menor o igual que ${opts.max}.`);
    return n;
  }

  function optionalNumber(value, label, options) {
    if (value === null || value === undefined || value === '') return null;
    return toNumber(value, label, options);
  }

  function round(value, decimals) {
    const factor = Math.pow(10, decimals);
    return Math.round((value + Number.EPSILON) * factor) / factor;
  }

  function validateInput(input) {
    if (!input || typeof input !== 'object') fail('Faltan datos de entrada.');

    const station = input.station || {};
    const panel = input.panel || {};
    const array = input.array || {};

    const data = {
      station: {
        vpvMax: toNumber(station.vpvMax, 'Vpv máx', { positive: true }),
        vpvMin: toNumber(station.vpvMin, 'Vpv mín', { positive: true }),
        vmpptMax: optionalNumber(station.vmpptMax, 'Vmppt máx', { positive: true }),
        ipvMax: toNumber(station.ipvMax, 'Ipv máx', { positive: true }),
        ppvMax: toNumber(station.ppvMax, 'Ppv máx', { positive: true }),
        controllerType: station.controllerType || 'mppt',
        currentPolicy: station.currentPolicy || 'limit',
        kVoltage: toNumber(station.kVoltage === undefined || station.kVoltage === '' ? 1.1 : station.kVoltage, 'Margen k_V', { min: 1 })
      },
      panel: {
        voc: toNumber(panel.voc, 'Voc', { positive: true }),
        vmp: toNumber(panel.vmp, 'Vmp', { positive: true }),
        isc: toNumber(panel.isc, 'Isc', { positive: true }),
        imp: toNumber(panel.imp, 'Imp', { positive: true }),
        pnom: toNumber(panel.pnom, 'Potencia nominal del panel', { positive: true }),
        alphaVoc: toNumber(panel.alphaVoc, 'Coeficiente αVoc', { min: -5, max: 5 }),
        alphaVmp: toNumber(panel.alphaVmp, 'Coeficiente αVmp', { min: -5, max: 5 }),
        alphaIsc: toNumber(panel.alphaIsc, 'Coeficiente αIsc', { min: -5, max: 5 }),
        alphaImp: toNumber(panel.alphaImp, 'Coeficiente αImp', { min: -5, max: 5 }),
        tmin: toNumber(panel.tmin, 'Temperatura mínima', { min: -60, max: 60 }),
        tmaxAmbient: optionalNumber(panel.tmaxAmbient, 'Temperatura ambiente máxima', { min: -40, max: 70 }),
        tmaxCell: optionalNumber(panel.tmaxCell, 'Temperatura máxima de célula', { min: -40, max: 120 })
      },
      array: {
        ns: toNumber(array.ns === undefined || array.ns === '' ? 1 : array.ns, 'Paneles en serie (Ns)', { integer: true, positive: true, max: 200 }),
        np: toNumber(array.np === undefined || array.np === '' ? 1 : array.np, 'Paneles en paralelo (Np)', { integer: true, positive: true, max: 200 }),
        etaSys: toNumber(array.etaSys === undefined || array.etaSys === '' ? 0.85 : array.etaSys, 'Rendimiento del sistema η_sys', { min: 0.1, max: 1 })
      }
    };

    if (data.station.vpvMin > data.station.vpvMax) {
      fail('Vpv mín no puede ser mayor que Vpv máx.');
    }
    if (data.station.vmpptMax !== null && data.station.vmpptMax > data.station.vpvMax) {
      fail('Vmppt máx no puede ser mayor que Vpv máx.');
    }
    if (data.station.vmpptMax !== null && data.station.vmpptMax < data.station.vpvMin) {
      fail('Vmppt máx no puede ser menor que Vpv mín.');
    }
    if (CURRENT_POLICIES.indexOf(data.station.currentPolicy) === -1) {
      fail('Política de corriente no válida.');
    }
    if (CONTROLLER_TYPES.indexOf(data.station.controllerType) === -1) {
      fail('Tipo de controlador no válido.');
    }
    if (data.panel.vmp > data.panel.voc) {
      fail('Vmp no puede ser mayor que Voc.');
    }
    if (data.panel.imp > data.panel.isc) {
      fail('Imp no puede ser mayor que Isc.');
    }
    if (data.panel.tmaxCell === null && data.panel.tmaxAmbient === null) {
      fail('Indica la temperatura ambiente máxima (Tmax_amb) o la temperatura máxima de célula (Tmax_cel).');
    }
    if (data.panel.tmaxCell === null && data.panel.tmaxAmbient !== null && data.panel.tmaxAmbient < data.panel.tmin) {
      fail('La temperatura ambiente máxima no puede ser menor que la temperatura mínima.');
    }
    if (data.panel.tmaxCell !== null && data.panel.tmaxCell < data.panel.tmin) {
      fail('La temperatura máxima de célula no puede ser menor que la temperatura mínima.');
    }

    return data;
  }

  function calculateCompatibility(input) {
    const data = validateInput(input);
    const st = data.station;
    const pn = data.panel;
    const ar = data.array;

    const hotCellEstimated = pn.tmaxCell === null;
    const hotCellTemp = hotCellEstimated ? pn.tmaxAmbient + HOT_CELL_OFFSET : pn.tmaxCell;

    // Valores de un panel en condiciones extremas
    const vocColdPanel = pn.voc * (1 + (pn.alphaVoc / 100) * (pn.tmin - 25));
    const vmpHotPanel = pn.vmp * (1 + (pn.alphaVmp / 100) * (hotCellTemp - 25));
    const iscHotPanel = pn.isc * (1 + (pn.alphaIsc / 100) * (hotCellTemp - 25));
    const impHotPanel = pn.imp * (1 + (pn.alphaImp / 100) * (hotCellTemp - 25));

    // Valores del arreglo (Ns serie, Np paralelo)
    const vocArrCold = vocColdPanel * ar.ns;
    const vmpArrHot = vmpHotPanel * ar.ns;
    const iscArrHot = iscHotPanel * ar.np;
    const impArrHot = impHotPanel * ar.np;
    const pArr = pn.pnom * ar.ns * ar.np;

    // Regla 1: tensión máxima en frío (límite duro) y margen recomendado
    const marginV = st.vpvMax / vocArrCold;
    const vocExceeds = vocArrCold > st.vpvMax;
    const marginLow = !vocExceeds && marginV < st.kVoltage;

    // Regla 2: ventana MPPT con Vmp en caliente
    const belowMpptMin = vmpArrHot < st.vpvMin;
    const aboveMpptMax = st.vmpptMax !== null && vmpArrHot > st.vmpptMax;

    // Regla 3: corriente (límite duro o blando según manual)
    const currentIsHard = st.currentPolicy === 'imp' || st.currentPolicy === 'isc';
    const currentMeasured = st.currentPolicy === 'isc' ? iscArrHot : impArrHot;
    const currentLabel = st.currentPolicy === 'isc' ? 'Isc en caliente' : 'Imp en caliente';
    const currentExceeds = currentMeasured > st.ipvMax;
    const currentHardFail = currentIsHard && currentExceeds;
    const currentClipped = !currentIsHard && currentExceeds;
    const iEf = Math.min(Math.max(impArrHot, 0), st.ipvMax);

    // Regla 4: potencia como criterio de rendimiento
    const powerClipped = pArr > st.ppvMax;
    const clippedPower = Math.max(0, pArr - st.ppvMax);
    const utilizationP = pArr > 0 ? Math.min(pArr, st.ppvMax) / pArr : 0;
    const smallPanel = !powerClipped && pArr < st.ppvMax * SMALL_PANEL_RATIO;
    const pEf = Math.min(pArr, st.ppvMax, Math.max(0, vmpArrHot * iEf));
    const estimatedChargePower = ar.etaSys * pEf;

    const checks = [
      {
        id: 'voc_max',
        label: 'Tensión máxima en frío (Voc del arreglo)',
        value: round(vocArrCold, 2),
        limit: st.vpvMax,
        unit: 'V',
        status: vocExceeds ? 'fail' : 'ok',
        detail: vocExceeds
          ? `Supera Vpv máx por ${round(vocArrCold - st.vpvMax, 2)} V. No conectar.`
          : `Queda ${round(st.vpvMax - vocArrCold, 2)} V por debajo de Vpv máx.`
      },
      {
        id: 'voltage_margin',
        label: `Margen de tensión (k_V recomendado ≥ ${st.kVoltage.toFixed(2)})`,
        value: round(marginV, 3),
        limit: st.kVoltage,
        unit: '×',
        status: vocExceeds ? 'fail' : (marginLow ? 'warn' : 'ok'),
        detail: vocExceeds
          ? 'Sin margen: Voc en frío ya supera el límite.'
          : (marginLow
            ? `Margen menor que ${st.kVoltage.toFixed(2)}. Añade margen por variaciones de temperatura o tolerancias.`
            : 'Margen de tensión suficiente.')
      },
      {
        id: 'mppt_min',
        label: 'Tensión mínima de operación (Vmp en caliente)',
        value: round(vmpArrHot, 2),
        limit: st.vpvMin,
        unit: 'V',
        status: belowMpptMin ? 'warn' : 'ok',
        detail: belowMpptMin
          ? `Por debajo de Vpv mín (${st.vpvMin} V) en condición caliente: el MPPT puede no arrancar o producir menos.`
          : `Por encima de Vpv mín (${st.vpvMin} V).`
      }
    ];

    if (st.vmpptMax !== null) {
      checks.push({
        id: 'mppt_max',
        label: 'Tensión máxima de seguimiento (Vmp en caliente)',
        value: round(vmpArrHot, 2),
        limit: st.vmpptMax,
        unit: 'V',
        status: aboveMpptMax ? 'fail' : 'ok',
        detail: aboveMpptMax
          ? `Supera Vmppt máx (${st.vmpptMax} V) en caliente.`
          : `Dentro de Vmppt máx (${st.vmpptMax} V).`
      });
    }

    checks.push({
      id: 'current',
      label: `${currentLabel} vs Ipv máx`,
      value: round(currentMeasured, 2),
      limit: st.ipvMax,
      unit: 'A',
      status: currentHardFail ? 'fail' : (currentClipped ? 'warn' : 'ok'),
      detail: currentHardFail
        ? `Supera Ipv máx (${st.ipvMax} A). Según la política seleccionada, no se permite exceder la corriente.`
        : (currentClipped
          ? `Supera Ipv máx (${st.ipvMax} A); el MPPT limitará la corriente de entrada.`
          : `No supera Ipv máx (${st.ipvMax} A).`)
    });

    checks.push({
      id: 'power',
      label: 'Potencia del arreglo vs Ppv máx',
      value: round(pArr, 1),
      limit: st.ppvMax,
      unit: 'W',
      status: powerClipped || smallPanel ? 'warn' : 'ok',
      detail: powerClipped
        ? `La estación recortará ${round(clippedPower, 1)} W (U_P = ${round(utilizationP * 100, 1)} %). No es un fallo; es rendimiento limitado.`
        : (smallPanel
          ? `Arreglo pequeño frente a Ppv máx (${st.ppvMax} W): carga más lenta.`
          : 'Potencia nominal dentro del límite de la estación.')
    });

    const failed = checks.filter(function (c) { return c.status === 'fail'; });
    const warned = checks.filter(function (c) { return c.status === 'warn'; });

    let status = STATUS.GREEN;
    if (failed.length > 0) status = STATUS.RED;
    else if (warned.length > 0) status = STATUS.YELLOW;

    const reasons = [];
    if (vocExceeds) reasons.push(`Voc en frío (${round(vocArrCold, 1)} V) supera Vpv máx (${st.vpvMax} V).`);
    if (aboveMpptMax) reasons.push(`Vmp en caliente (${round(vmpArrHot, 1)} V) supera Vmppt máx (${st.vmpptMax} V).`);
    if (currentHardFail) reasons.push(`${currentLabel} (${round(currentMeasured, 2)} A) supera Ipv máx (${st.ipvMax} A).`);
    if (marginLow) reasons.push(`Margen de tensión ${round(marginV, 2)} menor que k_V = ${st.kVoltage.toFixed(2)}.`);
    if (belowMpptMin) reasons.push(`Vmp en caliente (${round(vmpArrHot, 1)} V) por debajo de Vpv mín (${st.vpvMin} V).`);
    if (currentClipped) reasons.push(`El MPPT limitará la corriente a ${st.ipvMax} A.`);
    if (powerClipped) reasons.push(`Potencia recortada: excedente de ${round(clippedPower, 1)} W (U_P = ${round(utilizationP * 100, 1)} %).`);
    if (smallPanel) reasons.push(`Arreglo pequeño (${round(pArr, 0)} W) frente a Ppv máx (${st.ppvMax} W).`);

    let summary;
    if (status === STATUS.RED) {
      summary = 'No compatible: ' + reasons.join(' ');
    } else if (status === STATUS.YELLOW) {
      summary = 'Compatible con condiciones: ' + reasons.join(' ');
    } else {
      summary = `Compatible: Voc en frío (${round(vocArrCold, 1)} V) y Vmp en caliente (${round(vmpArrHot, 1)} V) están dentro de los límites configurados.`;
    }

    const notes = [];
    if (hotCellEstimated) {
      notes.push({
        type: 'info',
        text: `Temperatura de célula en calor estimada como Tmax_amb + ${HOT_CELL_OFFSET} °C = ${round(hotCellTemp, 1)} °C. Ajusta Tmax_cel si el fabricante da otro valor.`
      });
    }
    if (st.controllerType === 'pwm') {
      notes.push({
        type: 'info',
        text: 'Controlador PWM: el voltaje de operación debe acoplarse a la batería; la ventana MPPT no aplica igual que en MPPT. Verifica el manual.'
      });
    }
    if (powerClipped) {
      notes.push({
        type: 'warn',
        text: `P_arr (${round(pArr, 1)} W) supera Ppv máx (${st.ppvMax} W). Factor de utilización de potencia U_P = ${round(utilizationP, 3)}. El excedente no se aprovecha.`
      });
    }
    if (currentClipped) {
      notes.push({
        type: 'warn',
        text: `Corriente limitada por la estación: I_ef = ${round(iEf, 2)} A.`
      });
    }
    notes.push({
      type: 'info',
      text: `Potencia efectiva estimada P_ef = ${round(pEf, 1)} W; potencia de carga estimada ≈ ${round(estimatedChargePower, 1)} W con η_sys = ${ar.etaSys}.`
    });
    notes.push({
      type: 'manual',
      text: 'Estimación orientativa. Prevalece siempre el manual del fabricante de la estación y del panel.'
    });

    return {
      status,
      summary,
      reasons,
      checks,
      notes,
      values: {
        hotCellTemp: round(hotCellTemp, 2),
        hotCellEstimated,
        panel: {
          vocCold: round(vocColdPanel, 3),
          vmpHot: round(vmpHotPanel, 3),
          iscHot: round(iscHotPanel, 3),
          impHot: round(impHotPanel, 3)
        },
        array: {
          ns: ar.ns,
          np: ar.np,
          vocCold: round(vocArrCold, 3),
          vmpHot: round(vmpArrHot, 3),
          iscHot: round(iscArrHot, 3),
          impHot: round(impArrHot, 3),
          pArr: round(pArr, 2)
        },
        marginV: round(marginV, 3),
        kVoltage: st.kVoltage,
        iEf: round(iEf, 3),
        pEf: round(pEf, 2),
        estimatedChargePower: round(estimatedChargePower, 2),
        utilizationP: round(utilizationP, 4),
        clippedPower: round(clippedPower, 2),
        etaSys: ar.etaSys,
        currentPolicy: st.currentPolicy,
        currentMeasured: round(currentMeasured, 3),
        controllerType: st.controllerType
      }
    };
  }

  return {
    STATUS,
    HOT_CELL_OFFSET,
    SMALL_PANEL_RATIO,
    CURRENT_POLICIES,
    CONTROLLER_TYPES,
    validateInput,
    calculateCompatibility
  };
});
