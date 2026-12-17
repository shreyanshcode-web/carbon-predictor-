process.env.NODE_ENV = 'test';
const test = require('node:test');
const assert = require('node:assert');

const app = require('../gateway');
let server;
const PORT = 3010;

test.before(() => {
    server = app.listen(PORT);
});

test.after(() => {
    server.close();
});

test('API Integration Tests via Gateway', async (t) => {
    const baseUrl = `http://localhost:${PORT}`;
    const testEmail = `test_${Math.floor(Math.random() * 10000)}@greenmind.com`;
    let userKey = '';

    await t.test('Security Headers Validation', async () => {
        const res = await fetch(`${baseUrl}/api/users/sarah`);
        assert.strictEqual(res.status, 200);
        assert.strictEqual(res.headers.get('x-content-type-options'), 'nosniff');
        assert.strictEqual(res.headers.get('x-frame-options'), 'DENY');
        assert.strictEqual(res.headers.get('x-xss-protection'), '1; mode=block');
        assert.strictEqual(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
        assert.ok(res.headers.get('strict-transport-security'), 'HSTS header should be present');
    });

    await t.test('Health Check Endpoint returns service status', async () => {
        const res = await fetch(`${baseUrl}/api/health`);
        assert.strictEqual(res.status, 200);
        const data = await res.json();
        assert.strictEqual(data.status, 'healthy');
        assert.ok(data.uptime > 0, 'Uptime should be positive');
        assert.ok(Array.isArray(data.services), 'Services should be an array');
        assert.strictEqual(data.services.length, 5, 'Should have 5 registered services');
        assert.ok(data.memory.heapUsed, 'Memory stats should be present');
        assert.ok(data.timestamp, 'Timestamp should be present');
    });

    await t.test('Secure User Registration Endpoint with PBKDF2', async () => {
        const res = await fetch(`${baseUrl}/api/users/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: 'Test Cadet',
                email: testEmail,
                password: 'password123Secure',
                type: 'Urban Commuter',
                city: 'Chicago',
                latitude: 41.8781,
                longitude: -87.6298
            })
        });

        assert.strictEqual(res.status, 201, 'Should create new profile and return 201 status');
        const data = await res.json();
        assert.strictEqual(data.email, testEmail);
        assert.strictEqual(data.password, undefined, 'Sensitive password hashes should never be returned');
        assert.ok(data.digitalTwin, 'Should include default digital twin scores');
        assert.strictEqual(data.digitalTwin.mobility_score, 60, 'Default mobility score should be 60');
        userKey = data.id;
    });

    await t.test('Duplicate registration prevention', async () => {
        const res = await fetch(`${baseUrl}/api/users/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: 'Duplicate User',
                email: testEmail,
                password: 'password123Secure'
            })
        });
        assert.strictEqual(res.status, 400, 'Should reject duplicate email registration');
        const data = await res.json();
        assert.ok(data.error.includes('already exists'), 'Error should mention user exists');
    });

    await t.test('Registration Input Validation - invalid email', async () => {
        const res = await fetch(`${baseUrl}/api/users/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: 'Shorty',
                email: 'bad_email',
                password: 'validpassword123'
            })
        });
        assert.strictEqual(res.status, 400, 'Should reject invalid email format');
    });

    await t.test('Registration Input Validation - short password', async () => {
        const res = await fetch(`${baseUrl}/api/users/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: 'Shorty',
                email: 'unique@test.com',
                password: '123'
            })
        });
        assert.strictEqual(res.status, 400, 'Should reject passwords shorter than 6 chars');
    });

    await t.test('Registration Input Validation - missing fields', async () => {
        const res = await fetch(`${baseUrl}/api/users/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'OnlyName' })
        });
        assert.strictEqual(res.status, 400, 'Should reject when required fields are missing');
    });

    await t.test('Secure Login - success case', async () => {
        const res = await fetch(`${baseUrl}/api/users/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: testEmail,
                password: 'password123Secure'
            })
        });
        assert.strictEqual(res.status, 200);
        const data = await res.json();
        assert.strictEqual(data.name, 'Test Cadet');
        assert.strictEqual(data.password, undefined, 'Password should not be in response');
    });

    await t.test('Secure Login - wrong password', async () => {
        const res = await fetch(`${baseUrl}/api/users/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: testEmail,
                password: 'wrong_password'
            })
        });
        assert.strictEqual(res.status, 401);
    });

    await t.test('Secure Login - missing credentials', async () => {
        const res = await fetch(`${baseUrl}/api/users/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({})
        });
        assert.strictEqual(res.status, 400);
    });

    await t.test('Profile retrieval for existing users', async () => {
        for (const user of ['sarah', 'david', 'elena']) {
            const res = await fetch(`${baseUrl}/api/users/${user}`);
            assert.strictEqual(res.status, 200);
            const data = await res.json();
            assert.ok(data.name, `${user} should have a name`);
            assert.ok(data.digitalTwin, `${user} should have digital twin data`);
            assert.strictEqual(data.password, undefined, `${user} password should not leak`);
        }
    });

    await t.test('Profile retrieval - non-existent user returns 404', async () => {
        const res = await fetch(`${baseUrl}/api/users/nonexistent_user_xyz`);
        assert.strictEqual(res.status, 404);
    });

    await t.test('Digital Twin score update', async () => {
        const res = await fetch(`${baseUrl}/api/users/sarah/twin`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                mobility_score: 85,
                energy_score: 90,
                food_score: 75,
                waste_score: 80,
                overall_carbon_score: 82
            })
        });
        assert.strictEqual(res.status, 200);
        const data = await res.json();
        assert.strictEqual(data.digitalTwin.mobility_score, 85);
        assert.strictEqual(data.digitalTwin.overall_carbon_score, 82);
    });

    await t.test('Carbon Engine calculate - standard scenario', async () => {
        const res = await fetch(`${baseUrl}/api/carbon/calculate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                evStatus: 2,
                plantBasedDays: 5,
                solarCapacitykW: 8,
                flightHours: 20,
                acTempSetting: 25,
                latitude: 41.8781,
                longitude: -87.6298,
                aqi: 50,
                pm2_5: 12,
                plannerModifiers: [],
                transitDays: 4,
                heatingType: 2,
                wasteDivertedPercent: 80
            })
        });

        assert.strictEqual(res.status, 200);
        const data = await res.json();
        assert.ok(data.currentTotalTons > 0, 'Total carbon must be positive');
        assert.ok(data.mobilityTons >= 0, 'Mobility tons should be non-negative');
        assert.ok(data.energyTons >= 0, 'Energy tons should be non-negative');
        assert.ok(data.foodTons >= 0, 'Food tons should be non-negative');
        assert.ok(data.wasteTons >= 0, 'Waste tons should be non-negative');
        assert.ok(typeof data.targetTotalTons === 'number', 'Target should be numeric');
        assert.ok(typeof data.savingsKg === 'number', 'Savings should be numeric');
    });

    await t.test('Carbon Engine calculate - high emission scenario', async () => {
        const res = await fetch(`${baseUrl}/api/carbon/calculate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                evStatus: 0,
                plantBasedDays: 0,
                solarCapacitykW: 0,
                flightHours: 60,
                acTempSetting: 18,
                latitude: 37.7749,
                longitude: -122.4194,
                aqi: 150,
                pm2_5: 80,
                plannerModifiers: [],
                transitDays: 0,
                heatingType: 0,
                wasteDivertedPercent: 0
            })
        });

        assert.strictEqual(res.status, 200);
        const highData = await res.json();
        assert.ok(highData.currentTotalTons > 5, 'High emission scenario should produce > 5 tons');
    });

    await t.test('Carbon Engine calculate - with planner modifiers', async () => {
        const res = await fetch(`${baseUrl}/api/carbon/calculate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                evStatus: 1,
                plantBasedDays: 3,
                solarCapacitykW: 5,
                flightHours: 10,
                acTempSetting: 24,
                plannerModifiers: [
                    { completed: true, co2Saved: 18 },
                    { completed: false, co2Saved: 12 },
                    { completed: true, co2Saved: 8 }
                ],
                transitDays: 2,
                heatingType: 1,
                wasteDivertedPercent: 50
            })
        });

        assert.strictEqual(res.status, 200);
        const data = await res.json();
        assert.ok(data.targetTotalTons < data.currentTotalTons, 'Target should be less when planner tasks are completed');
    });

    await t.test('Prediction Engine forecast - 30 day period', async () => {
        const res = await fetch(`${baseUrl}/api/prediction/forecast`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ currentTons: 4.5, targetTons: 3.0, days: 30 })
        });

        assert.strictEqual(res.status, 200);
        const data = await res.json();
        assert.strictEqual(data.timeLabels.length, 5, '30 day forecast should have 5 labels');
        assert.strictEqual(data.currentCoords.length, 5, 'Should have 5 data points');
        assert.ok(data.maxVal > 0, 'Max value should be positive');
    });

    await t.test('Prediction Engine forecast - 90 day period', async () => {
        const res = await fetch(`${baseUrl}/api/prediction/forecast`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ currentTons: 4.5, targetTons: 3.0, days: 90 })
        });

        assert.strictEqual(res.status, 200);
        const data = await res.json();
        assert.strictEqual(data.timeLabels.length, 3, '90 day forecast should have 3 labels');
    });

    await t.test('Prediction Engine forecast - annual period', async () => {
        const res = await fetch(`${baseUrl}/api/prediction/forecast`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ currentTons: 4.5, targetTons: 3.0, days: 365 })
        });

        assert.strictEqual(res.status, 200);
        const data = await res.json();
        assert.strictEqual(data.timeLabels.length, 4, 'Annual forecast should have 4 quarterly labels');
    });

    await t.test('Chat Service - footprint explanation query', async () => {
        const res = await fetch(`${baseUrl}/api/chat/query`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                query: 'Why was my footprint high this week?',
                scores: { currentTons: 3.4, mobility: 40, energy: 55, food: 80 },
                profile: { treeCanopyDensity: 'Medium (15% coverage)', localTransportQuality: 'High' }
            })
        });

        assert.strictEqual(res.status, 200);
        const data = await res.json();
        assert.ok(data.reply.length > 0, 'Reply should not be empty');
        assert.ok(data.reply.includes('3.4'), 'Reply should reference user current tons');
    });

    await t.test('Chat Service - EV query', async () => {
        const res = await fetch(`${baseUrl}/api/chat/query`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                query: 'What if I buy an EV?',
                scores: { currentTons: 5.0, mobility: 50, energy: 70, food: 60 },
                profile: {}
            })
        });

        assert.strictEqual(res.status, 200);
        const data = await res.json();
        assert.ok(data.reply.includes('EV'), 'Reply should mention EV');
    });

    await t.test('Chat Service - tree canopy query', async () => {
        const res = await fetch(`${baseUrl}/api/chat/query`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                query: 'Tell me about tree canopy in my area',
                scores: { currentTons: 3.0, mobility: 70, energy: 65, food: 75 },
                profile: { treeCanopyDensity: 'Dense (55% coverage)' }
            })
        });

        assert.strictEqual(res.status, 200);
        const data = await res.json();
        assert.ok(data.reply.includes('canopy') || data.reply.includes('tree'), 'Reply should discuss tree coverage');
    });

    await t.test('Chat Service - reduction tips query', async () => {
        const res = await fetch(`${baseUrl}/api/chat/query`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                query: 'Can you suggest tips to reduce my footprint?',
                scores: { currentTons: 4.0, mobility: 55, energy: 60, food: 50 },
                profile: {}
            })
        });

        assert.strictEqual(res.status, 200);
        const data = await res.json();
        assert.ok(data.reply.includes('reduction') || data.reply.includes('Save') || data.reply.includes('Transit'), 'Reply should provide reduction tips');
    });

    await t.test('Chat Service - generic query with personalized insight', async () => {
        const res = await fetch(`${baseUrl}/api/chat/query`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                query: 'What is my current status?',
                scores: { currentTons: 3.5, mobility: 70, energy: 80, food: 60 },
                profile: {}
            })
        });

        assert.strictEqual(res.status, 200);
        const data = await res.json();
        assert.ok(data.reply.includes('Personalized Insight'), 'Reply should include personalized insight');
    });

    await t.test('Chat Service - empty query returns error', async () => {
        const res = await fetch(`${baseUrl}/api/chat/query`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: '', scores: {}, profile: {} })
        });
        assert.strictEqual(res.status, 400, 'Empty query should return 400');
    });

    await t.test('Recommendation Engine - fallback recommendations', async () => {
        const res = await fetch(`${baseUrl}/api/recommendations/evaluate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                treeCanopyDensity: 'Low (5% coverage)',
                localTransportQuality: 'High (Subway/Metro)',
                overallScore: 55,
                latitude: 37.7749,
                longitude: -122.4194,
                aqi: 50
            })
        });

        assert.strictEqual(res.status, 200);
        const data = await res.json();
        assert.ok(Array.isArray(data), 'Recommendations should be an array');
        assert.ok(data.length > 0, 'Should return at least one recommendation');
        for (const rec of data) {
            assert.ok(rec.id, 'Each recommendation should have an id');
            assert.ok(rec.title, 'Each recommendation should have a title');
            assert.ok(rec.description, 'Each recommendation should have a description');
            assert.ok(rec.impact, 'Each recommendation should have an impact');
        }
    });
});
