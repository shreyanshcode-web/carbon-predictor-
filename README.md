# GreenMind AI — Carbon Footprint Awareness Platform

> **Challenge 3**: Design a solution that helps individuals **understand, track, and reduce** their carbon footprint through simple actions and personalized insights.

---

## 🌍 Problem Statement Alignment

GreenMind AI directly addresses the Carbon Footprint Awareness challenge by providing:

| Challenge Requirement | GreenMind AI Solution |
|---|---|
| **Understand** carbon footprint | Interactive Digital Twin dashboard with real-time category breakdowns (Mobility, Energy, Food, Waste) and AI-powered explanations |
| **Track** carbon footprint | Per-category scoring system, historical activity logs, transaction tracking, and ML-predicted emission forecasting |
| **Reduce** through simple actions | Carbon Reduction Planner with actionable weekly tasks, gamified badge system, and personalized AI recommendations |
| **Personalized insights** | Gemini AI-powered chat assistant, location-aware recommendations using Earth Engine data, and What-If scenario simulator |

---

## 🏗️ Architecture Overview

GreenMind AI uses a **microservices architecture** deployed on Google Cloud Run, with an Express.js API Gateway routing to five specialized services:

```
┌─────────────────────────────────────────────────────┐
│                   API Gateway                        │
│    (Security Headers, Rate Limiting, Compression)    │
├──────┬──────┬──────────────┬──────────┬──────────────┤
│ User │Carbon│Recommendation│Prediction│    Chat      │
│Service│Engine│   Engine     │  Engine  │  Service     │
│      │      │  (Gemini AI) │   (ML)   │ (Gemini AI)  │
└──────┴──────┴──────────────┴──────────┴──────────────┘
```

### Microservices

1. **User Service** (`/api/users`) — Authentication (PBKDF2 hashing), profile management, Digital Twin state storage
2. **Carbon Engine** (`/api/carbon`) — IPCC/IEA emission factor calculations with 11-feature ML predictor
3. **Recommendation Engine** (`/api/recommendations`) — Gemini AI-powered personalized recommendations with rule-based fallback
4. **Prediction Engine** (`/api/prediction`) — Time-series emission forecasting with SVG-ready coordinate generation
5. **Chat Service** (`/api/chat`) — Conversational AI assistant for carbon footprint Q&A with personalized insights

---

## 🔬 Key Technical Features

### Machine Learning Engine
- Custom **Multi-Variable Linear Regression** model trained via Batch Gradient Descent
- **11 lifestyle + environmental features**: EV status, plant-based days, solar capacity, flight hours, AC settings, AQI, PM2.5, grid emission factor, transit days, heating type, waste diversion
- **Z-Score normalization** for feature scaling
- Trained on 600 synthetic samples derived from IEA/IPCC baseline coefficients

### Carbon Footprint Tracking
- **Real-time What-If Simulator**: 8 interactive sliders for modeling lifestyle changes
- **Digital Twin System**: Personalized carbon profiles with category scores
- **Emission Forecasting**: 30-day, 90-day, and annual projection curves
- **Activity History**: Mobility logs and transaction-based carbon accounting

### Personalized Insights
- **AI Chat Assistant**: Natural language queries about carbon footprint with context-aware responses
- **Location-Aware Recommendations**: Uses latitude/longitude, AQI, tree canopy density, and transit access
- **Carbon Reduction Planner**: Weekly actionable tasks with CO₂ impact tracking
- **Achievement Badges**: Gamified milestones to encourage sustained behavior change

### Security
- **PBKDF2 password hashing** with random salts and timing-safe comparison
- **Comprehensive security headers**: CSP, HSTS, X-Frame-Options, X-Content-Type-Options
- **API rate limiting** with sliding window algorithm and automatic cleanup
- **Input sanitization** and XSS prevention

### Accessibility
- **WCAG 2.1 AA compliant**: Semantic HTML, ARIA labels, keyboard navigation
- **Screen reader support**: ARIA tab roles, labeled form controls, descriptive SVG charts
- **Responsive design**: Mobile-first layout with adaptive components

---

## 🚀 Quick Start

### Prerequisites
- Node.js >= 18.0.0
- npm >= 9.0.0

### Installation
```bash
npm install
```

### Development
```bash
npm run dev
```

### Testing
```bash
npm test
```

### Docker Deployment
```bash
docker build -t greenmind-ai .
docker run -p 8080:8080 greenmind-ai
```

### Google Cloud Run Deployment
```bash
gcloud run deploy greenmind-ai \
  --source . \
  --region us-central1 \
  --allow-unauthenticated
```

---

## 📊 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | Service health check with uptime and memory stats |
| `GET` | `/api/users/:profileId` | Retrieve user profile and Digital Twin data |
| `POST` | `/api/users/register` | Register new user with PBKDF2 hashing |
| `POST` | `/api/users/login` | Authenticate user credentials |
| `POST` | `/api/users/:profileId/twin` | Update Digital Twin scores |
| `POST` | `/api/carbon/calculate` | Calculate carbon footprint with ML prediction |
| `POST` | `/api/recommendations/evaluate` | Get personalized reduction recommendations |
| `POST` | `/api/prediction/forecast` | Generate emission forecast projections |
| `POST` | `/api/chat/query` | AI chat assistant for carbon Q&A |

---

## 🧪 Testing

The test suite uses Node.js native test runner (`node:test`) with comprehensive coverage:

- **Integration Tests**: Full API endpoint testing through the gateway
- **Unit Tests**: ML predictor model validation (convergence, normalization, predictions)
- **Security Tests**: Header validation, password handling, input validation
- **Edge Cases**: Boundary inputs, error handling, duplicate prevention

---

## 📁 Project Structure

```
├── gateway.js                    # API Gateway with security middleware
├── app.js                        # Frontend application logic
├── index.html                    # Dashboard UI with accessibility
├── styles.css                    # Responsive design system
├── services/
│   ├── user-service.js           # Authentication & profile management
│   ├── carbon-engine.js          # IPCC emission calculations
│   ├── recommendation-engine.js  # Gemini AI recommendations
│   ├── prediction-engine.js      # Time-series forecasting
│   ├── chat-service.js           # AI chat assistant
│   └── ml-predictor.js           # Custom ML regression model
├── tests/
│   ├── gateway.test.js           # Integration test suite
│   └── ml-predictor.test.js      # ML unit test suite
├── Dockerfile                    # Cloud Run container config
└── package.json                  # Dependencies & scripts
```

---

## 📜 License

MIT License - Built for the Carbon Footprint Awareness Platform Challenge.

## Project files

- [package.json](package.json)
- [tests](tests)
