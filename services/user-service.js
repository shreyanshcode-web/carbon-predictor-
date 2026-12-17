'use strict';

const express = require('express');
const router = express.Router();
const crypto = require('crypto');

/** @constant {number} PBKDF2_ITERATIONS - Number of hashing iterations */
const PBKDF2_ITERATIONS = 1000;
/** @constant {number} PBKDF2_KEY_LENGTH - Derived key length in bytes */
const PBKDF2_KEY_LENGTH = 64;
/** @constant {string} PBKDF2_DIGEST - Hash function for PBKDF2 */
const PBKDF2_DIGEST = 'sha512';
/** @constant {number} SALT_LENGTH - Random salt length in bytes */
const SALT_LENGTH = 16;
/** @constant {number} MIN_PASSWORD_LENGTH - Minimum acceptable password length */
const MIN_PASSWORD_LENGTH = 6;
/** @constant {RegExp} EMAIL_REGEX - RFC 5322 simplified email validation pattern */
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * @description Generates a cryptographically secure password hash using PBKDF2.
 * @param {string} password - Plain text password to hash
 * @returns {string} Salt and hash in format "salt:hash" (both hex-encoded)
 */
function hashPassword(password) {
    const salt = crypto.randomBytes(SALT_LENGTH).toString('hex');
    const hash = crypto.pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, PBKDF2_KEY_LENGTH, PBKDF2_DIGEST).toString('hex');
    return `${salt}:${hash}`;
}

/**
 * @description Verifies a plain text password against a stored PBKDF2 hash.
 * Uses timing-safe comparison to prevent timing attacks.
 * @param {string} password - Plain text password to verify
 * @param {string} storedPassword - Stored "salt:hash" string from database
 * @returns {boolean} True if password matches, false otherwise
 */
function verifyPassword(password, storedPassword) {
    if (!storedPassword || !storedPassword.includes(':')) return false;
    const [salt, originalHash] = storedPassword.split(':');
    const hash = crypto.pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, PBKDF2_KEY_LENGTH, PBKDF2_DIGEST).toString('hex');
    try {
        return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(originalHash, 'hex'));
    } catch {
        return false;
    }
}

/**
 * @description Creates a safe copy of a user profile without sensitive fields.
 * @param {Object} profile - Raw user profile object
 * @returns {Object} Profile object without password field
 */
function sanitizeProfile(profile) {
    const safe = { ...profile };
    delete safe.password;
    return safe;
}

/**
 * @description Converts an email address to a database-safe key format.
 * @param {string} email - Email address to convert
 * @returns {string} Sanitized database key string
 */
function emailToKey(email) {
    return email.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
}

// Pre-hashed default password "password123" for safety alignment
const defaultHashedPassword = hashPassword('password123');

/**
 * @description Mock Firestore Database Storage.
 * @type {Object.<string, Object>}
 */
const firestoreDb = {
    sarah_greenmind_com: {
        id: 'sarah',
        name: 'Sarah',
        email: 'sarah@greenmind.com',
        password: defaultHashedPassword,
        type: 'Urban Commuter',
        treeCanopyDensity: 'Medium (15% coverage)',
        localTransportQuality: 'High (Subway/Busses near 200m)',
        digitalTwin: {
            mobility_score: 72,
            energy_score: 81,
            food_score: 65,
            waste_score: 54,
            overall_carbon_score: 68
        },
        history: {
            mobility: [
                { name: 'Commute to Office', distance: '12 km', mode: 'ICE Vehicle', co2: '2.30 kg' },
                { name: 'Grocery Run', distance: '3 km', mode: 'ICE Vehicle', co2: '0.58 kg' },
                { name: 'Weekend Outing', distance: '22 km', mode: 'ICE Vehicle', co2: '4.22' },
                { name: 'Gym Trip', distance: '5 km', mode: 'Walk', co2: '0.00' }
            ],
            transactions: [
                { merchant: 'Shell Gas Station', amount: '$45.00', category: 'transport', co2: '18.2' },
                { merchant: 'Whole Foods Market', amount: '$82.50', category: 'food', co2: '6.4' },
                { merchant: 'Uber Trip Pool', amount: '$18.20', category: 'transport', co2: '1.2' },
                { merchant: 'PG&E Electric Utility', amount: '$112.00', category: 'utilities', co2: '42.5' }
            ]
        }
    },
    david_greenmind_com: {
        id: 'david',
        name: 'David',
        email: 'david@greenmind.com',
        password: defaultHashedPassword,
        type: 'Suburban Homeowner',
        treeCanopyDensity: 'High (35% coverage)',
        localTransportQuality: 'Low (Car-dependent, no subway)',
        digitalTwin: {
            mobility_score: 42,
            energy_score: 48,
            food_score: 45,
            waste_score: 38,
            overall_carbon_score: 43
        },
        history: {
            mobility: [
                { name: 'Commute to Office', distance: '35 km', mode: 'ICE SUV', co2: '8.40 kg' },
                { name: 'School Drop-off', distance: '8 km', mode: 'ICE SUV', co2: '1.92' },
                { name: 'Hardware Store Run', distance: '14 km', mode: 'ICE SUV', co2: '3.36' }
            ],
            transactions: [
                { merchant: 'Chevron Gas Station', amount: '$72.00', category: 'transport', co2: '32.1' },
                { merchant: 'Costco Wholesale', amount: '$240.00', category: 'food', co2: '28.6' },
                { merchant: 'Local Gas utility', amount: '$180.00', category: 'utilities', co2: '92.0' }
            ]
        }
    },
    elena_greenmind_com: {
        id: 'elena',
        name: 'Elena',
        email: 'elena@greenmind.com',
        password: defaultHashedPassword,
        type: 'Off-grid Enthusiast',
        treeCanopyDensity: 'Dense (55% coverage)',
        localTransportQuality: 'Medium (Bike lanes present)',
        digitalTwin: {
            mobility_score: 95,
            energy_score: 94,
            food_score: 90,
            waste_score: 88,
            overall_carbon_score: 92
        },
        history: {
            mobility: [
                { name: 'Grocery Run', distance: '4 km', mode: 'Electric Bike', co2: '0.02' },
                { name: 'Friend visit', distance: '10 km', mode: 'Electric Bike', co2: '0.05' },
                { name: 'Intercity Rail travel', distance: '90 km', mode: 'Electric Train', co2: '0.45' }
            ],
            transactions: [
                { merchant: 'Local Farmer\'s Market', amount: '$38.00', category: 'food', co2: '0.2' },
                { merchant: 'REI Eco Gear', amount: '$95.00', category: 'shopping', co2: '1.8' },
                { merchant: 'Municipal Recycling Depot', amount: '$15.00', category: 'shopping', co2: '-5.0' }
            ]
        }
    }
};

/**
 * @description Maps short switcher profile IDs to database key formats.
 * @type {Readonly<Object.<string, string>>}
 */
const PROFILE_ID_MAP = Object.freeze({
    sarah: 'sarah_greenmind_com',
    david: 'david_greenmind_com',
    elena: 'elena_greenmind_com'
});

/**
 * @description Resolves a profile identifier to its database key.
 * @param {string} profileId - Short or full profile identifier
 * @returns {string} Database key string
 */
function mapProfileId(profileId) {
    return PROFILE_ID_MAP[profileId] || profileId;
}

/**
 * @route GET /api/users/:profileId
 * @description Retrieves a user profile and Digital Twin state from mock Firestore.
 */
router.get('/:profileId', (req, res) => {
    const profileId = mapProfileId(req.params.profileId);
    console.log(`[USER-SERVICE] Fetching profile data for user: ${profileId}`);
    const profile = firestoreDb[profileId];
    if (profile) {
        res.json(sanitizeProfile(profile));
    } else {
        res.status(404).json({ error: 'Profile not found' });
    }
});

/**
 * @route POST /api/users/:profileId/twin
 * @description Updates a user's digital twin scores in the mock database.
 */
router.post('/:profileId/twin', (req, res) => {
    const profileId = mapProfileId(req.params.profileId);
    const { mobility_score, energy_score, food_score, waste_score, overall_carbon_score } = req.body;

    console.log(`[USER-SERVICE] Syncing Digital Twin scores for user: ${profileId}`);
    const profile = firestoreDb[profileId];
    if (profile) {
        profile.digitalTwin = {
            mobility_score: mobility_score ?? profile.digitalTwin.mobility_score,
            energy_score: energy_score ?? profile.digitalTwin.energy_score,
            food_score: food_score ?? profile.digitalTwin.food_score,
            waste_score: waste_score ?? profile.digitalTwin.waste_score,
            overall_carbon_score: overall_carbon_score ?? profile.digitalTwin.overall_carbon_score
        };
        res.json(sanitizeProfile(profile));
    } else {
        res.status(404).json({ error: 'Profile not found' });
    }
});

/**
 * @route POST /api/users/register
 * @description Registers a new user with PBKDF2 password hashing and input validation.
 */
router.post('/register', (req, res) => {
    const { name, email, password, type, city, latitude, longitude } = req.body;
    console.log(`[USER-SERVICE] Registering new user: ${email}`);

    if (!name || !email || !password) {
        return res.status(400).json({ error: 'Name, email, and password are required' });
    }

    if (!EMAIL_REGEX.test(email)) {
        return res.status(400).json({ error: 'Invalid email address format' });
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
        return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long` });
    }

    const key = emailToKey(email);
    if (firestoreDb[key]) {
        return res.status(400).json({ error: 'User already exists with this email' });
    }

    const newProfile = {
        id: key,
        name,
        email,
        password: hashPassword(password),
        type: type || 'Urban Commuter',
        city: city || 'San Francisco',
        latitude: latitude || 37.7749,
        longitude: longitude || -122.4194,
        treeCanopyDensity: 'Medium (15% coverage)',
        localTransportQuality: 'High (Subway/Busses near 200m)',
        digitalTwin: {
            mobility_score: 60,
            energy_score: 65,
            food_score: 55,
            waste_score: 50,
            overall_carbon_score: 58
        },
        history: {
            mobility: [
                { name: 'Commute to Office', distance: '12 km', mode: 'ICE Vehicle', co2: '2.30 kg' }
            ],
            transactions: [
                { merchant: 'Whole Foods Market', amount: '$82.50', category: 'food', co2: '6.4' }
            ]
        }
    };

    firestoreDb[key] = newProfile;
    res.status(201).json(sanitizeProfile(newProfile));
});

/**
 * @route POST /api/users/login
 * @description Authenticates a user using PBKDF2 password verification.
 */
router.post('/login', (req, res) => {
    const { email, password } = req.body;
    console.log(`[USER-SERVICE] Authenticating user: ${email}`);

    if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
    }

    const key = emailToKey(email);
    const profile = firestoreDb[key];

    if (profile && verifyPassword(password, profile.password)) {
        res.json(sanitizeProfile(profile));
    } else {
        res.status(401).json({ error: 'Invalid email or password' });
    }
});

module.exports = router;
