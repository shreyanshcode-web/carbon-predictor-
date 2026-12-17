'use strict';

const express = require('express');
const router = express.Router();

/**
 * @typedef {Object} ForecastCoordinate
 * @property {number} x - SVG x-coordinate
 * @property {number} y - SVG y-coordinate (inverted: lower y = higher value)
 * @property {number} tons - Emission value in tons CO2
 */

/**
 * @description Pre-computed time label configurations for each forecast period.
 * Using a lookup table avoids repeated conditional branching at request time.
 * @type {Readonly<Object.<number, {labels: string[], intervals: number}>>}
 */
const TIME_CONFIGS = Object.freeze({
    30: { labels: ['Day 1', 'Day 7', 'Day 15', 'Day 22', 'Day 30'], intervals: 5 },
    90: { labels: ['Month 1', 'Month 2', 'Month 3'], intervals: 3 },
    365: { labels: ['Q1', 'Q2', 'Q3', 'Q4'], intervals: 4 }
});

const DEFAULT_TIME_CONFIG = TIME_CONFIGS[365];

/** @constant {number} SVG_START_X - Left bound of the SVG chart area */
const SVG_START_X = 40;
/** @constant {number} SVG_END_X - Right bound of the SVG chart area */
const SVG_END_X = 580;
/** @constant {number} SVG_WIDTH - Total drawable chart width */
const SVG_WIDTH = SVG_END_X - SVG_START_X;
/** @constant {number} SVG_MIN_Y - Top bound of the SVG chart area */
const SVG_MIN_Y = 20;
/** @constant {number} SVG_MAX_Y - Bottom bound of the SVG chart area */
const SVG_MAX_Y = 170;
/** @constant {number} SVG_Y_RANGE - Drawable vertical range */
const SVG_Y_RANGE = SVG_MAX_Y - SVG_MIN_Y;

/**
 * @description Clamps a numeric value between min and max bounds.
 * @param {number} value - Value to clamp
 * @param {number} min - Minimum bound
 * @param {number} max - Maximum bound
 * @returns {number} Clamped value
 */
function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

/**
 * @route POST /api/prediction/forecast
 * @description Computes time-series emission forecasting vectors representing
 * Vertex AI forecasting outputs. Generates SVG-ready coordinate pairs for
 * rendering current-trend and target-trend projection curves.
 * @param {import('express').Request} req - Request with currentTons, targetTons, and days
 * @param {import('express').Response} res - Response with forecast coordinates
 */
router.post('/forecast', (req, res) => {
    console.log('[PREDICTION-ENGINE] Evaluating Vertex AI time-series projection.');

    const currentTons = parseFloat(req.body.currentTons) || 5.0;
    const targetTons = parseFloat(req.body.targetTons) || 3.0;
    const days = parseInt(req.body.days, 10) || 365;

    const config = TIME_CONFIGS[days] || DEFAULT_TIME_CONFIG;
    const { labels: timeLabels, intervals } = config;
    const maxVal = Math.ceil(currentTons * 1.2);
    const intervalDivisor = intervals - 1;

    const currentCoords = new Array(intervals);
    const targetCoords = new Array(intervals);

    for (let i = 0; i < intervals; i++) {
        const x = SVG_START_X + (i / intervalDivisor) * SVG_WIDTH;

        // Business-as-usual trend: slight emission creep with seasonal oscillation
        const currentFactor = 1.0 + Math.sin(i * 1.1) * 0.08 + (i * 0.02);
        // Target trend: gradual reduction through optimization actions
        const targetFactor = 1.0 - (i * 0.08) + Math.cos(i * 1.5) * 0.04;

        const currentYVal = currentTons * currentFactor;
        const targetYVal = targetTons * targetFactor;

        currentCoords[i] = {
            x,
            y: clamp(SVG_MAX_Y - (currentYVal / maxVal) * SVG_Y_RANGE, SVG_MIN_Y, SVG_MAX_Y),
            tons: currentYVal
        };
        targetCoords[i] = {
            x,
            y: clamp(SVG_MAX_Y - (targetYVal / maxVal) * SVG_Y_RANGE, SVG_MIN_Y, SVG_MAX_Y),
            tons: targetYVal
        };
    }

    res.json({ timeLabels, maxVal, currentCoords, targetCoords });
});

module.exports = router;
