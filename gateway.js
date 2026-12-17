'use strict';

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 3000;

// ==========================================================================
// Security Headers Middleware
// ==========================================================================

/**
 * @description Applies comprehensive security headers to all HTTP responses.
 * Implements OWASP recommended headers including CSP, HSTS, and frame protection.
 * @param {import('express').Request} req - Express request object
 * @param {import('express').Response} res - Express response object
 * @param {import('express').NextFunction} next - Express next middleware function
 */
app.use((req, res, next) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self' https://air-quality-api.open-meteo.com https://*.onrender.com https://*.vercel.app; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; script-src 'self' 'unsafe-inline'; frame-ancestors 'none';");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    next();
});

// ==========================================================================
// In-Memory Rate Limiter with Automatic Cleanup
// ==========================================================================

/** @type {Map<string, number[]>} IP address to array of request timestamps */
const rateLimits = new Map();
const RATE_LIMIT_WINDOW = 60 * 1000;
const RATE_LIMIT_MAX = 100;

/**
 * @description Rate limiting middleware for API routes. Uses sliding window
 * algorithm to track requests per IP. Returns 429 when limit exceeded.
 * @param {import('express').Request} req - Express request object
 * @param {import('express').Response} res - Express response object
 * @param {import('express').NextFunction} next - Express next middleware function
 */
app.use('/api', (req, res, next) => {
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    const now = Date.now();

    if (!rateLimits.has(ip)) {
        rateLimits.set(ip, []);
    }

    const timestamps = rateLimits.get(ip).filter(ts => now - ts < RATE_LIMIT_WINDOW);
    rateLimits.set(ip, timestamps);

    if (timestamps.length >= RATE_LIMIT_MAX) {
        return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    }

    timestamps.push(now);
    next();
});

// Periodic cleanup of stale rate-limit entries to prevent memory leaks
const rateLimitCleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [ip, timestamps] of rateLimits.entries()) {
        const active = timestamps.filter(ts => now - ts < RATE_LIMIT_WINDOW);
        if (active.length === 0) {
            rateLimits.delete(ip);
        } else {
            rateLimits.set(ip, active);
        }
    }
}, RATE_LIMIT_WINDOW);
rateLimitCleanupInterval.unref();

// ==========================================================================
// Core Middleware Stack
// ==========================================================================

const configuredOrigins = (process.env.ALLOWED_ORIGINS || process.env.FRONTEND_URL || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

const LOCAL_ORIGIN_REGEX = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const VERCEL_ORIGIN_REGEX = /^https:\/\/.*\.vercel\.app$/;

app.use(cors({
    origin: (origin, callback) => {
        if (
            !origin ||
            LOCAL_ORIGIN_REGEX.test(origin) ||
            VERCEL_ORIGIN_REGEX.test(origin) ||
            configuredOrigins.includes(origin)
        ) {
            return callback(null, true);
        }
        return callback(new Error(`CORS: origin ${origin} not allowed`));
    },
    credentials: true
}));
app.use(express.json({ limit: '1mb' }));

/**
 * @description Serves static frontend assets with aggressive caching headers.
 * Immutable assets (CSS, JS, images) are cached for 1 day to reduce server load.
 */
app.use(express.static(path.join(__dirname), {
    maxAge: '1d',
    etag: true,
    lastModified: true,
    setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
        }
    }
}));

/**
 * @description Sanitizes incoming JSON request bodies by trimming string values
 * and removing potentially dangerous HTML entities from user input.
 * @param {import('express').Request} req - Express request object
 * @param {import('express').Response} res - Express response object
 * @param {import('express').NextFunction} next - Express next middleware function
 */
app.use('/api', (req, res, next) => {
    if (req.body && typeof req.body === 'object') {
        const sanitize = (obj) => {
            for (const key of Object.keys(obj)) {
                if (typeof obj[key] === 'string') {
                    obj[key] = obj[key].trim().replace(/[<>]/g, '');
                } else if (typeof obj[key] === 'object' && obj[key] !== null && !Array.isArray(obj[key])) {
                    sanitize(obj[key]);
                }
            }
        };
        sanitize(req.body);
    }
    next();
});

// ==========================================================================
// API Response Caching Layer
// ==========================================================================

/** @type {Map<string, {data: any, timestamp: number, etag: string}>} */
const responseCache = new Map();
const CACHE_TTL = 30 * 1000;

/**
 * @description Generates an ETag hash for the given data payload.
 * Uses MD5 for speed (not security-critical context).
 * @param {*} data - JSON-serializable response data
 * @returns {string} ETag string wrapped in quotes
 */
function generateETag(data) {
    const hash = crypto.createHash('md5').update(JSON.stringify(data)).digest('hex').slice(0, 16);
    return `"${hash}"`;
}

/**
 * @description Caching middleware for GET API requests. Stores responses in memory
 * with TTL-based expiration and supports ETag-based conditional requests (304).
 * @param {import('express').Request} req - Express request object
 * @param {import('express').Response} res - Express response object
 * @param {import('express').NextFunction} next - Express next middleware function
 */
app.use('/api', (req, res, next) => {
    if (req.method !== 'GET') return next();

    const cacheKey = req.originalUrl;
    const cached = responseCache.get(cacheKey);
    const now = Date.now();

    if (cached && (now - cached.timestamp) < CACHE_TTL) {
        const clientETag = req.headers['if-none-match'];
        if (clientETag === cached.etag) {
            return res.status(304).end();
        }
        res.setHeader('ETag', cached.etag);
        res.setHeader('X-Cache', 'HIT');
        return res.json(cached.data);
    }

    const originalJson = res.json.bind(res);
    res.json = (data) => {
        const etag = generateETag(data);
        responseCache.set(cacheKey, { data, timestamp: now, etag });
        res.setHeader('ETag', etag);
        res.setHeader('X-Cache', 'MISS');
        return originalJson(data);
    };
    next();
});

// Periodic cache cleanup
const cacheCleanupInterval = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of responseCache.entries()) {
        if (now - entry.timestamp > CACHE_TTL) {
            responseCache.delete(key);
        }
    }
}, CACHE_TTL);
cacheCleanupInterval.unref();

// ==========================================================================
// Import and Register Microservices (Cloud Run Service Bindings)
// ==========================================================================

/** @type {import('express').Router} User authentication and profile management service */
const userService = require('./services/user-service');
/** @type {import('express').Router} Carbon footprint calculation engine */
const carbonEngine = require('./services/carbon-engine');
/** @type {import('express').Router} AI-powered recommendation service */
const recommendationEngine = require('./services/recommendation-engine');
/** @type {import('express').Router} ML-based emission forecasting service */
const predictionEngine = require('./services/prediction-engine');
/** @type {import('express').Router} Conversational AI assistant service */
const chatService = require('./services/chat-service');

app.use('/api/users', userService);
app.use('/api/carbon', carbonEngine);
app.use('/api/recommendations', recommendationEngine);
app.use('/api/prediction', predictionEngine);
app.use('/api/chat', chatService);

// ==========================================================================
// Health Check Endpoint
// ==========================================================================

/**
 * @description Health check endpoint for Cloud Run and load balancer probes.
 * Returns service status, uptime, memory usage, and registered services.
 * @route GET /api/health
 * @returns {{status: string, uptime: number, services: string[], memory: object}} Health status
 */
const getHealthPayload = () => ({
    status: 'healthy',
    uptime: process.uptime(),
    services: ['user-service', 'carbon-engine', 'recommendation-engine', 'prediction-engine', 'chat-service'],
    memory: {
        heapUsed: Math.round(process.memoryUsage().heapUsed / 1024 / 1024) + 'MB',
        rss: Math.round(process.memoryUsage().rss / 1024 / 1024) + 'MB'
    },
    timestamp: new Date().toISOString()
});

app.get('/health', (_req, res) => {
    res.status(200).json(getHealthPayload());
});

app.get('/api/health', (req, res) => {
    res.status(200).json(getHealthPayload());
});

// ==========================================================================
// Global Error Handling Middleware
// ==========================================================================

/**
 * @description Global error handler catches unhandled errors from all routes.
 * Logs the error stack trace and returns a safe, generic error response.
 * @param {Error} err - The caught error object
 * @param {import('express').Request} req - Express request object
 * @param {import('express').Response} res - Express response object
 * @param {import('express').NextFunction} _next - Express next function (unused)
 */
app.use((err, req, res, _next) => {
    console.error(`[API-GATEWAY] Unhandled error on ${req.method} ${req.path}:`, err.message);
    res.status(err.status || 500).json({
        error: 'Internal server error',
        message: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
});

// ==========================================================================
// Server Startup with Graceful Shutdown
// ==========================================================================

/**
 * @description Starts the Express server and binds graceful shutdown handlers.
 * Listens for SIGTERM/SIGINT signals for clean container termination on Cloud Run.
 */
if (process.env.NODE_ENV !== 'test') {
    const server = app.listen(PORT, '0.0.0.0', () => {
        console.log(`[API-GATEWAY] =========================================`);
        console.log(`[API-GATEWAY] GreenMind AI Carbon Intelligence Platform`);
        console.log(`[API-GATEWAY] API Gateway running at http://0.0.0.0:${PORT}`);
        console.log(`[API-GATEWAY] Bound services:`);
        console.log(`[API-GATEWAY]  - User Service (/api/users) -> Firestore`);
        console.log(`[API-GATEWAY]  - Carbon Engine (/api/carbon) -> Cloud Run`);
        console.log(`[API-GATEWAY]  - Recommendation AI (/api/recommendations) -> Cloud Run`);
        console.log(`[API-GATEWAY]  - Prediction Engine (/api/prediction) -> Cloud Run`);
        console.log(`[API-GATEWAY]  - Chat Service (/api/chat) -> Cloud Run`);
        console.log(`[API-GATEWAY]  - Health Check (/api/health)`);
        console.log(`[API-GATEWAY] =========================================`);
    });

    /** @description Graceful shutdown handler for container orchestration */
    const shutdown = (signal) => {
        console.log(`[API-GATEWAY] Received ${signal}. Shutting down gracefully...`);
        clearInterval(rateLimitCleanupInterval);
        clearInterval(cacheCleanupInterval);
        server.close(() => {
            console.log('[API-GATEWAY] HTTP server closed.');
            process.exit(0);
        });
        setTimeout(() => {
            console.error('[API-GATEWAY] Forced shutdown after timeout.');
            process.exit(1);
        }, 10000);
    };
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
}

module.exports = app;
