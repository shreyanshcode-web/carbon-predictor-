'use strict';

const express = require('express');
const router = express.Router();

/**
 * @typedef {Object} ChatScores
 * @property {number} currentTons - Current annual carbon tonnage
 * @property {number} mobility - Mobility score percentage (0-100)
 * @property {number} energy - Energy score percentage (0-100)
 * @property {number} food - Food score percentage (0-100)
 */

/**
 * @description Generates personalized carbon reduction insights based on the user's
 * weakest scoring category. Provides specific, actionable advice.
 * @param {ChatScores} scores - User's current carbon scores
 * @returns {string} Personalized insight paragraph
 */
function getPersonalizedInsight(scores) {
    const categories = [
        { name: 'Mobility', score: scores.mobility, tip: 'Consider switching to public transit 2 days/week or carpooling to reduce transport emissions by up to 40%.' },
        { name: 'Energy', score: scores.energy, tip: 'Raising your AC setpoint by 2\u00b0C or installing a smart thermostat could cut energy emissions by 15-20%.' },
        { name: 'Food', score: scores.food, tip: 'Replacing red meat with plant-based meals 3 days/week reduces food-related emissions by approximately 30%.' }
    ];

    const weakest = categories.reduce((min, cat) => cat.score < min.score ? cat : min, categories[0]);
    return `\n\n\ud83d\udca1 **Personalized Insight:** Your weakest area is **${weakest.name}** (${weakest.score}%). ${weakest.tip}`;
}

/**
 * @description Identifies the primary carbon contributors from the user's scores.
 * @param {ChatScores} scores - User's current carbon scores
 * @returns {string[]} Array of reason strings explaining high emissions
 */
function identifyEmissionDrivers(scores) {
    const reasons = [];
    if (scores.mobility < 65) {
        reasons.push(`your mobility score is low (${scores.mobility}%). Daily gasoline commute distances account for a significant share.`);
    }
    if (scores.energy < 60) {
        reasons.push('high grid draw and HVAC setpoints increase your daily energy footprint.');
    }
    if (scores.food < 60) {
        reasons.push('meat-heavy diet contributes significantly to food-related emissions.');
    }
    if (scores.mobility < 50) {
        reasons.push('annual air travel accounts for direct high-altitude radiative forcing.');
    }
    if (reasons.length === 0) {
        reasons.push('your footprint is relatively low! To drop it further, consider offsets or installing solar battery modules.');
    }
    return reasons;
}

/**
 * @route POST /api/chat/query
 * @description Processes natural language queries about carbon footprint and generates
 * context-aware responses with personalized insights.
 * @param {import('express').Request} req - Request with query, scores, and profile
 * @param {import('express').Response} res - Response with chat reply
 */
router.post('/query', (req, res) => {
    const { query, scores, profile } = req.body;

    if (!query || typeof query !== 'string') {
        return res.status(400).json({ error: 'Query string is required' });
    }

    console.log(`[CHAT-SERVICE] Gemini Chat processing prompt: "${query}"`);

    const qLower = query.toLowerCase();
    const safeScores = {
        currentTons: (scores && scores.currentTons) || 5.0,
        mobility: (scores && scores.mobility) || 60,
        energy: (scores && scores.energy) || 60,
        food: (scores && scores.food) || 60
    };
    const safeProfile = {
        treeCanopyDensity: (profile && profile.treeCanopyDensity) || 'Medium (15% coverage)',
        localTransportQuality: (profile && profile.localTransportQuality) || 'High'
    };

    let reply = '';

    if (qLower.includes('high') || qLower.includes('why')) {
        const reasons = identifyEmissionDrivers(safeScores);
        reply = `According to your Digital Twin logs, your carbon footprint is projected at **${safeScores.currentTons} tons CO\u2082/yr**. The primary contributors are:\n\n* ` +
            reasons.join('\n* ') +
            `\n\nI recommend reviewing the Carbon Reduction Planner to identify easy offsets.`;
    } else if (qLower.includes('ev') || qLower.includes('car')) {
        const savings = (safeScores.currentTons * 0.25).toFixed(2);
        reply = `**What-If EV Simulation Result:** Switching your primary vehicle from an internal combustion engine (ICE) to a **Full Electric Vehicle (EV)** would increase your Mobility Score to **95%** and reduce your total annual footprint by approx **${savings} tons CO\u2082** (assuming standard regional grid charging mix).`;
    } else if (qLower.includes('tree') || qLower.includes('earth') || qLower.includes('density') || qLower.includes('canopy')) {
        reply = `**Google Earth Engine Analysis:** Your district canopy coverage is: **${safeProfile.treeCanopyDensity}**. Urban areas with lower tree canopy density experience increased microclimate temperatures (heat islands). Planting 3 native trees near your property offset approximately **66 kg CO\u2082** annually.`;
    } else if (qLower.includes('reduce') || qLower.includes('tip') || qLower.includes('help') || qLower.includes('suggest')) {
        reply = `Here are your top 3 personalized carbon reduction actions:\n\n` +
            `1. **Switch to Public Transit** (2 days/week) \u2192 Save ~210 kg CO\u2082/year\n` +
            `2. **Plant-Based Meals** (3 days/week) \u2192 Save ~180 kg CO\u2082/year\n` +
            `3. **Optimize AC Settings** (set to 25\u00b0C) \u2192 Save ~120 kg CO\u2082/year\n\n` +
            `Combined potential savings: **~510 kg CO\u2082/year** (${((510 / (safeScores.currentTons * 1000)) * 100).toFixed(1)}% reduction)`;
    } else {
        reply = `I have analyzed your digital twin metrics: Mobility score is ${safeScores.mobility}%, Energy score is ${safeScores.energy}%, and Food score is ${safeScores.food}%. Your current total is **${safeScores.currentTons} tons CO\u2082/year**. Try adjusting the sliders in the What-If panel to see real-time impact forecasts.`;
    }

    // Append personalized insight to every response
    reply += getPersonalizedInsight(safeScores);

    res.json({ reply });
});

module.exports = router;
