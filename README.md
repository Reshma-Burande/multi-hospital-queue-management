# Multi-Hospital Queue & Appointment Management System

A simple full-stack healthcare application built with React, Vite, JavaScript, CSS, Python FastAPI, and SQLite.

## Features

- Patient registration and login
- Seeded hospitals and doctors loaded from SQLite through API requests
- Appointment booking with automatic queue tokens
- Patient appointment list and cancellation
- Hospital admin appointment dashboard and status updates
- Responsive healthcare-themed UI

## Project structure

```text
hospitalq/
├── backend/
│   ├── main.py
│   └── requirements.txt
├── frontend/
│   ├── package.json
│   ├── index.html
│   ├── public/manus-routes.json
│   └── src/
│       ├── App.jsx
│       └── styles.css
├── plan.md
└── TODO.md
```

## Run locally

1. Open two terminals in the project folder.
2. Backend:

   ```bash
   cd backend
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   uvicorn main:app --reload --port 8000
   ```

3. Frontend:

   ```bash
   cd frontend
   npm install
   npm run dev
   ```

4. Open the Vite URL shown in the frontend terminal. The Vite proxy sends `/api` calls to `http://localhost:8000`.

The SQLite file is created automatically at `backend/hospital_queue.db` and is seeded on first startup.

## Demo hospital admin

- Email: `admin@carebridge.test`
- Password: `admin123`

Choose **Hospital Admin** from the login page to open the admin dashboard after signing in.

## API overview

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/hospitals`
- `GET /api/hospitals/{hospital_id}/doctors`
- `POST /api/appointments`
- `GET /api/appointments/me`
- `PATCH /api/appointments/{appointment_id}/cancel`
- `GET /api/admin/appointments`
- `PATCH /api/admin/appointments/{appointment_id}/status`

A health check is available at `GET /api/health`.
