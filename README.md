# Karur Emergency Ambulance Portal

A prototype ambulance-coordination web application designed around a simple goal: help civilians raise an SOS request and allow ambulance drivers to receive and respond to alerts.

The project explores role-based access, OTP sign-in, REST APIs, live event updates with Socket.IO, driver availability, and location sharing.

> **Prototype notice:** This repository is an educational/demo project, not an operational emergency-response service. It is not connected to an officially verified ambulance dispatch network. Do not rely on it for emergencies. In India, call **112** for emergency assistance or **108** for ambulance services where available.

## Project at a glance

| Area | Current implementation |
| --- | --- |
| User roles | Civilian and ambulance driver |
| Backend | Node.js, Express |
| Database | MongoDB with Mongoose |
| Authentication | OTP verification and JWT |
| Real-time layer | Socket.IO |
| SMS | Mock mode or Twilio integration |
| Map display | Mock SVG map in the frontend |
| API | REST endpoints under `/api` |

## Core workflow

1. A civilian or driver enters their details and requests an OTP.
2. The backend creates or retrieves the user and generates an OTP.
3. The OTP is delivered through the configured mock or SMS mode.
4. After successful verification, the backend issues a JWT.
5. Authenticated users connect to Socket.IO.
6. A civilian can create an SOS alert; drivers can receive and respond to alerts.
7. Driver location and alert status updates can be broadcast to connected clients.

## Architecture

```mermaid
flowchart TD
    A[Frontend - HTML / React UI] -->|HTTP REST| B[Express API]
    A <-->|Socket.IO| C[Real-time events]
    B --> D[MongoDB / Mongoose]
    B --> E[OTP service]
    E --> F[Mock SMS]
    E --> G[Twilio SMS]
    B --> H[JWT authentication]
    C --> B
```

## Repository structure

```text
.
├── README.md
├── index.html                  # Root-level frontend entry
├── frontend/
│   └── index.html              # Frontend application
└── karur-ambulance-portal/
    └── karur-ambulance/
        ├── backend/
        │   ├── config/
        │   ├── controllers/
        │   ├── middleware/
        │   ├── models/
        │   ├── routes/
        │   ├── utils/
        │   ├── package.json
        │   └── server.js
        └── README.md
```

The backend source is inside `karur-ambulance-portal/karur-ambulance/backend`. The frontend is provided as a self-contained HTML application in `frontend/index.html`; the repository also contains a root-level `index.html`.

## Tech stack

- **Frontend:** HTML, CSS, JavaScript, React UI
- **Backend:** Node.js, Express
- **Database:** MongoDB, Mongoose
- **Real-time communication:** Socket.IO
- **Authentication:** JSON Web Tokens (JWT)
- **OTP delivery:** Mock sender / Twilio
- **Security middleware:** CORS, bcryptjs, express-rate-limit

## Run locally

### Requirements

- Node.js 18 or later
- npm
- MongoDB local instance or MongoDB Atlas
- Twilio credentials only if you want to test live SMS delivery

### 1. Clone the repository

```bash
git clone https://github.com/Ak-Siva/My-First-Mock-Project.git
cd My-First-Mock-Project
```

### 2. Configure the backend

```bash
cd karur-ambulance-portal/karur-ambulance/backend
npm install
```

Create a `.env` file in the backend directory:

```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/karur_ambulance
JWT_SECRET=replace_with_a_random_secret_at_least_32_characters
JWT_EXPIRES_IN=7d
OTP_MOCK=true
OTP_EXPIRY_MINUTES=10
CLIENT_URL=http://localhost:3000
```

For mock development, keep `OTP_MOCK=true`. The mock OTP is `123456` and is also exposed in the development API response. **Never use mock OTP mode in a deployed environment.**

To use Twilio instead, set `OTP_MOCK=false` and configure these environment variables:

```env
TWILIO_ACCOUNT_SID=your_account_sid
TWILIO_AUTH_TOKEN=your_auth_token
TWILIO_PHONE_NUMBER=your_twilio_number
```

Keep real credentials in environment variables or your hosting provider's secret manager. Never commit your `.env` file.

**Production configuration:** Set `NODE_ENV=production`, provide a random `JWT_SECRET` of at least 32 characters, set `OTP_MOCK=false`, configure `CLIENT_URL` with your exact frontend origin(s), and supply valid Twilio credentials. The server now refuses to start with missing production secrets or mock OTP mode enabled. Use HTTPS in production.

**After the OTP security update:** OTPs are now stored as bcrypt hashes. Any OTP already stored before this change in a running database is a legacy plaintext record and will be rejected; users should request a fresh OTP after deploying the update.

### 3. Start the backend

```bash
npm run dev
```

The API listens on the configured port (default: `5000`). A health endpoint is available at:

```text
http://localhost:5000/health
```

### 4. Open the frontend

Open `frontend/index.html` in a browser, or serve the frontend directory with a local static server:

```bash
npx serve frontend
```

Configure the frontend API and Socket.IO connection URLs to match your local backend before testing end-to-end flows.

## Connect the frontend to the backend

The root `index.html` now uses the backend API instead of the in-memory mock API.

1. Deploy the backend first and copy its public HTTPS origin (for example, `https://your-service.onrender.com`).
2. In the root `index.html`, set `window.APP_CONFIG.API_BASE_URL` to that origin, without a trailing slash.
3. Configure the backend `CLIENT_URL` to the exact origin serving this frontend.
4. Configure `JWT_SECRET`, `MONGODB_URI`, and live SMS credentials on the backend host. Keep `OTP_MOCK=false` in production.
5. Redeploy the frontend and test with non-emergency test accounts and data only.

The frontend loads the Socket.IO browser client from a CDN. Real-time updates require the backend URL to be configured and the backend to be running. The visual map remains a mock map; the current frontend does not display verified live ambulance positions.

## API overview

All API routes use the `/api` prefix.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/api/auth/send-otp` | Create/find a user and request an OTP |
| POST | `/api/auth/verify-otp` | Verify OTP and receive a JWT |
| GET | `/api/auth/me` | Get the authenticated user's profile |
| POST | `/api/alerts` | Create an SOS alert |
| GET | `/api/alerts` | Retrieve alerts visible to the user |
| PATCH | `/api/alerts/:id/accept` | Accept an alert |
| PATCH | `/api/alerts/:id/reject` | Reject an alert |
| PATCH | `/api/alerts/:id/complete` | Mark an alert complete |
| GET | `/api/drivers` | Retrieve active drivers |
| PATCH | `/api/drivers/location` | Update driver location |
| PATCH | `/api/drivers/status` | Update driver availability |

Protected endpoints require the authentication token expected by the backend middleware. See the route and middleware source for the current request requirements.

## Real-time events

The Socket.IO server authenticates connections with a JWT and places connected clients into role-specific and personal rooms.

| Event | Direction | Purpose |
| --- | --- | --- |
| `driver_location` | Client → server | Driver sends a location update |
| `new_sos_alert` | Server → drivers | Notify drivers about a new SOS |
| `alert_accepted` | Server → civilian | Notify civilian that an alert was accepted |
| `alert_rejected` | Server → civilian | Notify civilian about rejection |
| `alert_completed` | Server → civilian | Notify civilian about completion |
| `driver_location_updated` | Server → civilians | Broadcast driver location |
| `driver_status_updated` | Server → civilians | Broadcast driver availability |

## Demo notes

- Mock OTP mode uses the fixed code `123456`.
- The frontend map is currently a mock SVG visualization, not a live map or verified GPS dispatch map.
- Use test data only. Do not enter real patient information or sensitive personal data.
- A successful local run does not establish production readiness or emergency-service reliability.

## Security and production checklist

Before any real-world pilot, the implementation needs an independent security and operational review. In particular:

- Replace all development defaults; require a strong, environment-provided JWT secret.
- Ensure mock OTP mode is disabled outside local development.
- Review OTP generation, storage, expiry, attempt limits, and abuse prevention.
- Verify authorization for every civilian/driver action and every Socket.IO event.
- Validate and constrain location payloads; do not trust client-supplied identity or role data.
- Configure strict CORS origins, HTTPS, logging, monitoring, backups, and incident response.
- Add tests for authentication, alert ownership, role permissions, rate limits, and failure cases.
- Integrate only verified dispatch partners and validated map/location services before any operational use.

## Roadmap

- [ ] Replace the mock map with a properly configured map provider.
- [ ] Add automated backend tests and API documentation.
- [ ] Add frontend screenshots and a recorded demo.
- [ ] Add deployment instructions and environment-specific configuration.
- [ ] Complete security, privacy, accessibility, and reliability reviews.

## Contributing

Issues and pull requests are welcome. For substantial changes, open an issue first to describe the proposed improvement.

## License

No license is currently specified. Unless a license is added, the repository's code is not automatically granted permission for reuse or redistribution.

---

**Maintainer:** [Ak-Siva](https://github.com/Ak-Siva)  
**Project:** Karur Emergency Ambulance Portal
