'use strict';

const express = require('express');
const router = express.Router();
const mlPredictor = require('./ml-predictor');

/**
 * @typedef {Object} CarbonFactors
 * @property {Object} mobility - Transport emission coefficients
 * @property {Object} energy - Home energy emission coefficients
 * @property {Object} food - Dietary emission coefficients
 */

/**
 * @description IEA & IPCC Global Emission Factors Database coefficients.
 * All values are in kg CO2 per unit as specified in inline comments.
 * Object.freeze prevents accidental mutation of scientific constants.
 * @type {Readonly<CarbonFactors>}
 */
const CARBON_FACTORS = Object.freeze({
    mobility: Object.freeze({
        ice_car: 0.192,  // kg CO2 per km (IPCC average passenger vehicle)
        hybrid: 0.115,   // kg CO2 per km
        ev: 0.022,       // kg CO2 per km (average grid charging source)
        transit: 0.045,  // kg CO2 per passenger km (bus/metro)
        flight: 90.0     // kg CO2 per hour of flight
    }),
    energy: Object.freeze({
        electricity_grid: 0.384, // kg CO2 per kWh (IEA average power generation)
        natural_gas: 0.202,     // kg CO2 per kWh thermal
        ac_per_degree_hour: 0.15 // kg CO2 hourly per degree below 25 deg C
    }),
    food: Object.freeze({
        omnivore_day: 6.20,      // kg CO2 per day standard meat diet (IPCC)
        flexitarian_day: 3.80,   // kg CO2 per day reduced meat
        vegan_day: 1.90          // kg CO2 per day fully plant-based
    })
});

/** @type {ReadonlyArray<number>} Lookup table for transport emission factors indexed by evStatus */
const TRANSPORT_FACTOR_LUT = Object.freeze([
    CARBON_FACTORS.mobility.ice_car,
    CARBON_FACTORS.mobility.hybrid,
    CARBON_FACTORS.mobility.ev
]);

/** @type {ReadonlyArray<{electricLoad: number, gasCO2: number}>} Heating configuration lookup */
const HEATING_CONFIG_LUT = Object.freeze([
    { electricLoad: 0, gasCO2: 1200 },     // Gas Furnace
    { electricLoad: 2400, gasCO2: 0 },     // Electric Baseboard
    { electricLoad: 800, gasCO2: 0 }       // Heat Pump
]);

/**
 * @description Maps latitude/longitude to a realistic grid emission factor (kg CO2/kWh).
 * Uses regional grid data to estimate the carbon intensity of electricity generation.
 * @param {number} lat - Latitude coordinate (-90 to 90)
 * @param {number} lng - Longitude coordinate (-180 to 180)
 * @returns {number} Grid emission factor in kg CO2/kWh (typically 0.1 to 0.8)
 */
function getGridEmissionFactor(lat, lng) {
    let factor = 0.384;

    if (lat > 35 && lat < 70 && lng > -10 && lng < 30) {
        factor = 0.220; // Europe grid (cleaner due to renewables)
    } else if (lat > 30 && lat < 50 && lng > -95 && lng < -75) {
        factor = 0.480; // US Midwest (coal-heavy grid)
    } else if (lat > 32 && lat < 49 && lng > -125 && lng < -114) {
        factor = 0.280; // US West Coast (hydro/solar mix)
    }

    const wave = Math.sin(lat) * Math.cos(lng) * 0.04;
    return parseFloat((factor + wave).toFixed(3));
}

/**
 * @description Safely parses a numeric value from the request body with a fallback default.
 * @param {*} value - The raw value from request body
 * @param {number} defaultVal - Default value if parsing fails
 * @param {boolean} [isInt=false] - Whether to parse as integer
 * @returns {number} Parsed numeric value
 */
function safeParseNumber(value, defaultVal, isInt = false) {
    if (value === undefined || value === null) return defaultVal;
    const parsed = isInt ? parseInt(value, 10) : parseFloat(value);
    return isNaN(parsed) ? defaultVal : parsed;
}

/**
 * @description Calculates mobility emissions based on vehicle type, transit usage, and flight hours.
 * @param {number} evStatus - Vehicle type (0=ICE, 1=Hybrid, 2=EV)
 * @param {number} transitDays - Days per week using public transit
 * @param {number} flightHours - Annual flight hours
 * @returns {number} Annual mobility CO2 in kg
 */
function calculateMobilityCO2(evStatus, transitDays, flightHours) {
    const transportFactor = TRANSPORT_FACTOR_LUT[evStatus] || CARBON_FACTORS.mobility.ice_car;
    const transitDistanceAnnual = transitDays * 12 * 52;
    const travelDistance = Math.max(2000, 12000 - transitDistanceAnnual);

    return (travelDistance * transportFactor) +
           (transitDistanceAnnual * CARBON_FACTORS.mobility.transit) +
           (flightHours * CARBON_FACTORS.mobility.flight);
}

/**
 * @description Calculates home energy emissions based on heating, solar, AC, and grid factors.
 * @param {number} heatingType - Heating system (0=Gas, 1=Electric, 2=Heat Pump)
 * @param {number} solarCapacitykW - Installed solar panel capacity in kW
 * @param {number} acTempSetting - AC thermostat setting in Celsius
 * @param {number} gridEmissionFactor - Regional grid carbon intensity kg CO2/kWh
 * @returns {number} Annual energy CO2 in kg
 */
function calculateEnergyCO2(heatingType, solarCapacitykW, acTempSetting, gridEmissionFactor) {
    const heatingConfig = HEATING_CONFIG_LUT[heatingType] || HEATING_CONFIG_LUT[0];
    const houseElectricity = 4200 + heatingConfig.electricLoad;
    const solarGeneration = solarCapacitykW * 1300;
    const netElectricity = Math.max(0, houseElectricity - solarGeneration);

    let energyCO2 = (netElectricity * gridEmissionFactor) + heatingConfig.gasCO2;

    if (acTempSetting < 25) {
        const coolingHours = 1200;
        const tempDiff = 25 - acTempSetting;
        energyCO2 += tempDiff * CARBON_FACTORS.energy.ac_per_degree_hour * coolingHours;
    }

    return energyCO2;
}

/**
 * @description Calculates annual food-related carbon emissions based on diet composition.
 * @param {number} plantBasedDays - Days per week eating plant-based diet (0-7)
 * @returns {number} Annual food CO2 in kg
 */
function calculateFoodCO2(plantBasedDays) {
    const veganDays = Math.min(7, Math.max(0, plantBasedDays));
    const meatDays = 7 - veganDays;
    const avgDailyFoodCO2 = ((veganDays * CARBON_FACTORS.food.vegan_day) + (meatDays * CARBON_FACTORS.food.omnivore_day)) / 7;
    return avgDailyFoodCO2 * 365;
}

/**
 * @description Calculates waste-related emissions based on waste diversion percentage.
 * @param {number} wasteDivertedPercent - Percentage of waste diverted from landfill (0-100)
 * @returns {number} Annual waste CO2 in kg
 */
function calculateWasteCO2(wasteDivertedPercent) {
    const clampedPercent = Math.min(100, Math.max(0, wasteDivertedPercent));
    return Math.max(60.0, 450.0 * (1 - clampedPercent / 100));
}

/**
 * @route POST /api/carbon/calculate
 * @description Ingests activity parameters and applies IPCC emission database coefficients
 * combined with ML prediction to compute a comprehensive carbon footprint breakdown.
 * @param {import('express').Request} req - Request with activity parameters in body
 * @param {import('express').Response} res - Response with calculated carbon metrics
 */
router.post('/calculate', (req, res) => {
    console.log('[CARBON-ENGINE] Ingesting activity vectors for ML evaluation.');

    const evStatus = safeParseNumber(req.body.evStatus, 0, true);
    const plantBasedDays = safeParseNumber(req.body.plantBasedDays, 0, true);
    const solarCapacitykW = safeParseNumber(req.body.solarCapacitykW, 0);
    const flightHours = safeParseNumber(req.body.flightHours, 15);
    const acTempSetting = safeParseNumber(req.body.acTempSetting, 24);
    const lat = safeParseNumber(req.body.latitude, 37.7749);
    const lng = safeParseNumber(req.body.longitude, -122.4194);
    const currentAqi = safeParseNumber(req.body.aqi, 50);
    const currentPm = safeParseNumber(req.body.pm2_5, 15);
    const transitDays = safeParseNumber(req.body.transitDays, 0, true);
    const heatingType = safeParseNumber(req.body.heatingType, 0, true);
    const wasteDivertedPercent = safeParseNumber(req.body.wasteDivertedPercent, 20);
    const plannerModifiers = req.body.plannerModifiers;

    const gridEmissionFactor = getGridEmissionFactor(lat, lng);

    // Run custom Multi-Variable ML Predictor (11 features)
    const features = [
        evStatus, plantBasedDays, solarCapacitykW, flightHours,
        acTempSetting, currentAqi, currentPm, gridEmissionFactor,
        transitDays, heatingType, wasteDivertedPercent
    ];
    const predictedTotalTons = mlPredictor.predict(features);

    // Calculate individual category emissions
    const mobilityCO2 = calculateMobilityCO2(evStatus, transitDays, flightHours);
    const energyCO2 = calculateEnergyCO2(heatingType, solarCapacitykW, acTempSetting, gridEmissionFactor);
    const foodCO2 = calculateFoodCO2(plantBasedDays);
    const wasteCO2 = calculateWasteCO2(wasteDivertedPercent);

    // Apply planner checklist savings if completed
    let plannedSavings = 0;
    if (Array.isArray(plannerModifiers)) {
        for (const task of plannerModifiers) {
            if (task && task.completed) {
                plannedSavings += (task.co2Saved || 0) * 52;
            }
        }
    }

    const netMobilityTons = parseFloat((mobilityCO2 / 1000).toFixed(2));
    const netEnergyTons = parseFloat((energyCO2 / 1000).toFixed(2));
    const netFoodTons = parseFloat((foodCO2 / 1000).toFixed(2));
    const netWasteTons = parseFloat((wasteCO2 / 1000).toFixed(2));

    let computedSum = netMobilityTons + netEnergyTons + netFoodTons + netWasteTons;
    if (computedSum === 0) computedSum = 1;

    // Scale components to sum up to ML predicted value
    const scale = predictedTotalTons / computedSum;
    const finalMobilityTons = parseFloat((netMobilityTons * scale).toFixed(2));
    const finalEnergyTons = parseFloat((netEnergyTons * scale).toFixed(2));
    const finalFoodTons = parseFloat((netFoodTons * scale).toFixed(2));
    const finalWasteTons = parseFloat((netWasteTons * scale).toFixed(2));

    const totalAnnualTons = predictedTotalTons;
    const targetAnnualTons = parseFloat(Math.max(0.5, (totalAnnualTons * 1000 - plannedSavings) / 1000).toFixed(2));

    res.json({
        mobilityTons: finalMobilityTons,
        energyTons: finalEnergyTons,
        foodTons: finalFoodTons,
        wasteTons: finalWasteTons,
        currentTotalTons: totalAnnualTons,
        targetTotalTons: targetAnnualTons,
        savingsKg: Math.round(Math.max(0, totalAnnualTons - targetAnnualTons) * 1000)
    });
});

module.exports = router;
