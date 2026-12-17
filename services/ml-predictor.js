'use strict';

/**
 * @module ml-predictor
 * @description GreenMind AI - Machine Learning Prediction Engine.
 * Implements a custom Multi-Variable Linear Regression model with Z-Score
 * normalization, trained via Batch Gradient Descent on 11 lifestyle and
 * environmental features to predict annual carbon emissions in tons CO2.
 */

/**
 * @class CarbonPredictorML
 * @description Multi-variable linear regression model for carbon emission prediction.
 * Features include vehicle type, diet, solar capacity, flights, HVAC settings,
 * air quality, grid intensity, transit usage, heating type, and waste diversion.
 */
class CarbonPredictorML {
    /**
     * @constructor
     * @description Initializes model parameters to empty state.
     */
    constructor() {
        /** @type {number[]} Learned feature weights */
        this.weights = [];
        /** @type {number} Learned bias term */
        this.bias = 0.0;
        /** @type {number[]} Feature means for Z-score normalization */
        this.means = [];
        /** @type {number[]} Feature standard deviations for Z-score normalization */
        this.stds = [];
        /** @type {boolean} Whether the model has been trained */
        this.isTrained = false;
    }

    /**
     * @description Generates a synthetic training dataset with 600 samples.
     * Each sample contains 11 lifestyle/environmental features and a ground-truth
     * carbon emission target calculated using IEA/IPCC baseline coefficients.
     * @returns {{features: number[], target: number}[]} Array of training samples
     */
    generateSyntheticData() {
        const dataset = new Array(600);
        for (let i = 0; i < 600; i++) {
            const evStatus = Math.floor(Math.random() * 3);
            const plantBasedDays = Math.floor(Math.random() * 8);
            const solarCapacitykW = Math.random() * 10;
            const flightHours = Math.random() * 60;
            const acTempSetting = 18 + Math.random() * 12;
            const localAqi = Math.random() * 200;
            const pm2_5 = localAqi * 0.4 + Math.random() * 15;
            const gridEmissionFactor = 0.15 + Math.random() * 0.65;
            const transitDays = Math.floor(Math.random() * 8);
            const heatingType = Math.floor(Math.random() * 3);
            const wasteDivertedPercent = Math.random() * 100;

            let carbonTons = 0.0;

            // 1. Mobility
            let transportFactor = 0.192;
            if (evStatus === 1) transportFactor = 0.115;
            if (evStatus === 2) transportFactor = 0.022;

            const annualDriveDistance = Math.max(2000, 12000 - (transitDays * 12 * 52));
            const transitDistance = transitDays * 12 * 52;
            carbonTons += (annualDriveDistance * transportFactor + transitDistance * 0.045 + flightHours * 90.0) / 1000;

            // 2. Home Energy
            let houseElectricity = 4200;
            let directGasHeatingCO2 = 0;
            if (heatingType === 0) {
                directGasHeatingCO2 = 1200;
            } else if (heatingType === 1) {
                houseElectricity += 2400;
            } else if (heatingType === 2) {
                houseElectricity += 800;
            }

            const solarOffset = solarCapacitykW * 1300;
            const netElectricity = Math.max(0, houseElectricity - solarOffset);
            let energyCO2 = netElectricity * gridEmissionFactor + directGasHeatingCO2;

            if (acTempSetting < 25) {
                energyCO2 += (25 - acTempSetting) * 0.15 * 1200;
            }
            carbonTons += energyCO2 / 1000;

            // 3. Food
            const meatDays = 7 - plantBasedDays;
            const avgDailyFoodCO2 = ((plantBasedDays * 1.90) + (meatDays * 6.20)) / 7;
            carbonTons += (avgDailyFoodCO2 * 365) / 1000;

            // 4. Waste & Environmental AQI Penalty
            const wasteCO2 = Math.max(60.0, 450.0 * (1 - wasteDivertedPercent / 100));
            const environmentalOverhead = (localAqi * 0.003) + (pm2_5 * 0.005);
            carbonTons += (wasteCO2 / 1000) + environmentalOverhead;

            // Add Gaussian-like noise
            carbonTons = Math.max(0.3, carbonTons + (Math.random() - 0.5) * 0.15);

            dataset[i] = {
                features: [
                    evStatus, plantBasedDays, solarCapacitykW, flightHours,
                    acTempSetting, localAqi, pm2_5, gridEmissionFactor,
                    transitDays, heatingType, wasteDivertedPercent
                ],
                target: carbonTons
            };
        }
        return dataset;
    }

    /**
     * @description Computes Z-score normalization parameters from the training dataset.
     * @param {{features: number[], target: number}[]} dataset - Training dataset
     * @returns {{scaledFeatures: number[][], targets: number[]}} Normalized features and targets
     */
    fitAndTransform(dataset) {
        const numSamples = dataset.length;
        const numFeatures = dataset[0].features.length;

        this.means = new Array(numFeatures).fill(0);
        this.stds = new Array(numFeatures).fill(0);

        // Compute means
        for (let j = 0; j < numFeatures; j++) {
            let sum = 0;
            for (let i = 0; i < numSamples; i++) {
                sum += dataset[i].features[j];
            }
            this.means[j] = sum / numSamples;
        }

        // Compute standard deviations
        for (let j = 0; j < numFeatures; j++) {
            let varianceSum = 0;
            for (let i = 0; i < numSamples; i++) {
                const diff = dataset[i].features[j] - this.means[j];
                varianceSum += diff * diff;
            }
            this.stds[j] = Math.sqrt(varianceSum / numSamples) || 1.0;
        }

        // Transform features
        const scaledFeatures = new Array(numSamples);
        const targets = new Array(numSamples);
        for (let i = 0; i < numSamples; i++) {
            scaledFeatures[i] = new Array(numFeatures);
            for (let j = 0; j < numFeatures; j++) {
                scaledFeatures[i][j] = (dataset[i].features[j] - this.means[j]) / this.stds[j];
            }
            targets[i] = dataset[i].target;
        }

        return { scaledFeatures, targets };
    }

    /**
     * @description Applies Z-score normalization to a single feature vector.
     * @param {number[]} features - Raw feature vector (11 elements)
     * @returns {number[]} Normalized feature vector
     */
    scaleFeatures(features) {
        const scaled = new Array(features.length);
        for (let i = 0; i < features.length; i++) {
            scaled[i] = (features[i] - this.means[i]) / this.stds[i];
        }
        return scaled;
    }

    /**
     * @description Trains the linear regression model using Batch Gradient Descent.
     * @param {number} [epochs=1200] - Number of training iterations
     * @param {number} [lr=0.03] - Learning rate for gradient updates
     */
    train(epochs = 1200, lr = 0.03) {
        console.log('[ML-ENGINE] Commencing expanded 11-feature training synthesis...');
        const dataset = this.generateSyntheticData();
        const { scaledFeatures, targets } = this.fitAndTransform(dataset);

        const numSamples = scaledFeatures.length;
        const numFeatures = scaledFeatures[0].length;

        // Xavier-like weight initialization
        this.weights = new Array(numFeatures);
        for (let j = 0; j < numFeatures; j++) {
            this.weights[j] = (Math.random() - 0.5) * 0.1;
        }
        this.bias = 0.0;

        console.log('[ML-ENGINE] Initiating Batch Gradient Descent training for 11 features...');

        for (let epoch = 1; epoch <= epochs; epoch++) {
            let totalLoss = 0.0;
            const weightGradients = new Array(numFeatures).fill(0);
            let biasGradient = 0.0;

            for (let i = 0; i < numSamples; i++) {
                const xi = scaledFeatures[i];
                let prediction = this.bias;
                for (let j = 0; j < numFeatures; j++) {
                    prediction += this.weights[j] * xi[j];
                }

                const error = prediction - targets[i];
                totalLoss += error * error;

                for (let j = 0; j < numFeatures; j++) {
                    weightGradients[j] += error * xi[j];
                }
                biasGradient += error;
            }

            for (let j = 0; j < numFeatures; j++) {
                this.weights[j] -= lr * (weightGradients[j] / numSamples);
            }
            this.bias -= lr * (biasGradient / numSamples);

            if (epoch % 300 === 0 || epoch === epochs) {
                const mse = totalLoss / (2 * numSamples);
                console.log(`[ML-ENGINE] Epoch ${epoch}/${epochs} - MSE: ${mse.toFixed(5)}`);
            }
        }

        this.isTrained = true;
        console.log('[ML-ENGINE] Expanded model trained successfully.');
        console.log(`[ML-ENGINE] Weights: [${this.weights.map(w => w.toFixed(4)).join(', ')}]`);
        console.log(`[ML-ENGINE] Bias: ${this.bias.toFixed(4)}`);
    }

    /**
     * @description Predicts annual carbon emissions for a given set of raw lifestyle features.
     * @param {number[]} rawFeatures - Array of 11 raw feature values
     * @returns {number} Predicted annual emissions in tons CO2 (minimum 0.1)
     */
    predict(rawFeatures) {
        if (!this.isTrained) {
            this.train();
        }

        const scaled = this.scaleFeatures(rawFeatures);
        let prediction = this.bias;
        for (let j = 0; j < scaled.length; j++) {
            prediction += this.weights[j] * scaled[j];
        }
        return parseFloat(Math.max(0.1, prediction).toFixed(2));
    }
}

/** @type {CarbonPredictorML} Singleton model instance, trained on module load */
const predictorInstance = new CarbonPredictorML();
predictorInstance.train();

module.exports = predictorInstance;
