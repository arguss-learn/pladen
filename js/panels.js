// Base de datos de paneles solares comunes

const commonPanels = [
  {
    id: 'panel-300w',
    name: 'Panel 300W',
    power: 300,
    area: 1.8,
    efficiency: 0.20,
    voltage: 24,
    current: 12.5,
    manufacturer: 'Genérico',
    description: 'Panel solar estándar de 300W'
  },
  {
    id: 'panel-400w',
    name: 'Panel 400W',
    power: 400,
    area: 2.2,
    efficiency: 0.22,
    voltage: 24,
    current: 16.7,
    manufacturer: 'Genérico',
    description: 'Panel solar de alta eficiencia 400W'
  },
  {
    id: 'panel-500w',
    name: 'Panel 500W',
    power: 500,
    area: 2.7,
    efficiency: 0.23,
    voltage: 48,
    current: 10.4,
    manufacturer: 'Genérico',
    description: 'Panel solar de alta potencia 500W'
  },
  {
    id: 'panel-325w-trina',
    name: 'Panel Trina 325W',
    power: 325,
    area: 1.9,
    efficiency: 0.21,
    voltage: 24,
    current: 13.5,
    manufacturer: 'Trina Solar',
    description: 'Panel Trina Solar de 325W'
  },
  {
    id: 'panel-370w-jinko',
    name: 'Panel Jinko 370W',
    power: 370,
    area: 2.0,
    efficiency: 0.22,
    voltage: 24,
    current: 15.4,
    manufacturer: 'Jinko Solar',
    description: 'Panel Jinko Solar de 370W'
  },
  {
    id: 'panel-415w-longi',
    name: 'Panel Longi 415W',
    power: 415,
    area: 2.2,
    efficiency: 0.23,
    voltage: 24,
    current: 17.3,
    manufacturer: 'Longi Solar',
    description: 'Panel Longi Solar de 415W'
  }
];

// Base de datos de baterías comunes
const commonBatteries = [
  {
    id: 'battery-5kwh',
    name: 'Batería 5kWh',
    capacity: 5,
    voltage: 48,
    chemistry: 'LiFePO4',
    maxChargeRate: 3,
    maxDischargeRate: 2,
    cycles: 6000,
    manufacturer: 'Genérico',
    description: 'Batería LiFePO4 de 5kWh'
  },
  {
    id: 'battery-10kwh',
    name: 'Batería 10kWh',
    capacity: 10,
    voltage: 48,
    chemistry: 'LiFePO4',
    maxChargeRate: 5,
    maxDischargeRate: 3,
    cycles: 6000,
    manufacturer: 'Genérico',
    description: 'Batería LiFePO4 de 10kWh'
  },
  {
    id: 'battery-3kwh',
    name: 'Batería 3kWh',
    capacity: 3,
    voltage: 24,
    chemistry: 'LiFePO4',
    maxChargeRate: 1.5,
    maxDischargeRate: 1,
    cycles: 6000,
    manufacturer: 'Genérico',
    description: 'Batería LiFePO4 de 3kWh'
  },
  {
    id: 'battery-1024wh',
    name: 'Batería 1024Wh (1kWh)',
    capacity: 1.024,
    voltage: 24,
    chemistry: 'LiFePO4',
    maxChargeRate: 0.5,
    maxDischargeRate: 0.3,
    cycles: 3000,
    manufacturer: 'EcoFlow',
    description: 'Batería portátil EcoFlow de 1024Wh'
  },
  {
    id: 'battery-2048wh',
    name: 'Batería 2048Wh (2kWh)',
    capacity: 2.048,
    voltage: 24,
    chemistry: 'LiFePO4',
    maxChargeRate: 1,
    maxDischargeRate: 0.8,
    cycles: 3000,
    manufacturer: 'EcoFlow',
    description: 'Batería portátil EcoFlow de 2048Wh'
  }
];

// Base de datos de inversores comunes
const commonInverters = [
  {
    id: 'inverter-3kw',
    name: 'Inversor 3kW',
    power: 3,
    efficiency: 0.95,
    voltageInput: 48,
    voltageOutput: 220,
    maxCurrent: 15,
    manufacturer: 'Genérico',
    description: 'Inversor solar de 3kW'
  },
  {
    id: 'inverter-5kw',
    name: 'Inversor 5kW',
    power: 5,
    efficiency: 0.95,
    voltageInput: 48,
    voltageOutput: 220,
    maxCurrent: 25,
    manufacturer: 'Genérico',
    description: 'Inversor solar de 5kW'
  },
  {
    id: 'inverter-8kw',
    name: 'Inversor 8kW',
    power: 8,
    efficiency: 0.96,
    voltageInput: 48,
    voltageOutput: 220,
    maxCurrent: 40,
    manufacturer: 'Genérico',
    description: 'Inversor solar de 8kW'
  },
  {
    id: 'inverter-3kw-solaredge',
    name: 'Inversor SolarEdge 3kW',
    power: 3,
    efficiency: 0.97,
    voltageInput: 48,
    voltageOutput: 220,
    maxCurrent: 15,
    manufacturer: 'SolarEdge',
    description: 'Inversor SolarEdge de 3kW con optimizadores'
  }
];

// Obtener paneles disponibles
function getAvailablePanels() {
  return commonPanels;
}

// Obtener baterías disponibles
function getAvailableBatteries() {
  return commonBatteries;
}

// Obtener inversores disponibles
function getAvailableInverters() {
  return commonInverters;
}

// Buscar panel por ID
function getPanelById(id) {
  return commonPanels.find(panel => panel.id === id);
}

// Buscar batería por ID
function getBatteryById(id) {
  return commonBatteries.find(battery => battery.id === id);
}

// Buscar inversor por ID
function getInverterById(id) {
  return commonInverters.find(inverter => inverter.id === id);
}

// Agregar panel personalizado
function addCustomPanel(panel) {
  const newPanel = {
    id: `custom-${Date.now()}`,
    ...panel
  };
  commonPanels.push(newPanel);
  return newPanel;
}

// Agregar batería personalizada
function addCustomBattery(battery) {
  const newBattery = {
    id: `custom-${Date.now()}`,
    ...battery
  };
  commonBatteries.push(newBattery);
  return newBattery;
}

// Agregar inversor personalizado
function addCustomInverter(inverter) {
  const newInverter = {
    id: `custom-${Date.now()}`,
    ...inverter
  };
  commonInverters.push(newInverter);
  return newInverter;
}

// Exportar funciones
window.SolarComponents = {
  getAvailablePanels,
  getAvailableBatteries,
  getAvailableInverters,
  getPanelById,
  getBatteryById,
  getInverterById,
  addCustomPanel,
  addCustomBattery,
  addCustomInverter
};