# AI-Powered Smart Hospital Queue & Appointment Management System (MediQueue AI)
## Live Demo

[Open MediQueue AI Website](PASTE_YOUR_VERCEL_URL_HERE)

---

A full-stack college final-year project built with **React + Vite** (frontend), **Python FastAPI + SQLAlchemy + SQLite** (backend), **Google Gemini API**, **TF-IDF RAG**, **n8n webhooks**, **MCP stdio tools**, and an **OpenClaw admin briefing workflow**.

---

## 1. Problem Statement
Outpatient departments (OPDs) across hospitals suffer from unpredictable waiting times, crowded lobbies, manual token slips, and lack of visibility across multiple hospitals and specialists. Patients have no reliable way to compare queue loads or track their turn remotely, while hospital staff lack real-time bottleneck visibility.

## 2. Objectives
- Provide a unified portal for patients to register, compare multiple hospitals and doctors, book/cancel appointments, and track live queue tokens.
- Automatically generate sequential daily queue tokens per doctor upon appointment confirmation.
- Separate **actual live queue position** from **advisory AI waiting-time estimates** using real queue state, historical consultation pace, and Gemini AI.
- Empower hospital administrators with a dashboard for live queue transitions, doctor management, and automated bottleneck briefings.
- Integrate modular AI and automation workflows (Gemini, RAG, n8n, MCP, OpenClaw) with strict security and non-diagnostic safety guardrails.

---

## 3. Requirements

### Functional Requirements
- Patient registration and JWT-based authentication (`patient` & `admin` roles).
- Multi-hospital directory and doctor search with specialization/availability filters.
- Appointment booking, automatic daily queue token generation, history tracking, and cancellation.
- Live queue board (`waiting` → `called` → `in_progress` → `completed` / `skipped`) with wait recalculation.
- Hospital Administrator dashboard (daily metrics, queue controls, doctor CRUD).
- AI Hospital Service Assistant (RAG + Gemini) with strict non-diagnosis guardrail.
- AI Waiting-Time Prediction separated from actual queue position.

### Non-Functional Requirements
- **Security:** Passwords hashed with `bcrypt`, stateless JWT RBAC, API keys stored exclusively in backend environment variables (`backend/.env`).
- **Maintainability:** Modular separation of routers, services, schemas, ORM models, integrations, and React API clients.
- **Reliability:** Graceful deterministic fallbacks when external API keys (Gemini / n8n) are unconfigured.

---

## 4. Architecture Overview

```text
+-------------------------------------------------------------------+
|                   FRONTEND (React + Vite + CSS)                   |
|  Home | Hospitals | Doctors | Book | Queue | Patient | Admin      |
+---------------------------------+---------------------------------+
                                  | REST JSON + Bearer JWT
                                  v
+-------------------------------------------------------------------+
|                 BACKEND (Python FastAPI + SQLite)                 |
|  Routers: auth, hospitals, doctors, appointments, queue, admin,   |
|           ai, integrations                                        |
|  Services: queue_service, ai_service                              |
|  Integrations: rag_service, n8n_webhook, openclaw_service         |
+------+------------------------+------------------------+----------+
       | SQLAlchemy ORM         | google-genai SDK       | HTTP Webhook
       v                        v                        v
+--------------+       +-----------------+      +-------------------+
| SQLite DB    |       | Google Gemini   |      | n8n Workflow      |
| (6 tables)   |       | API (Env Key)   |      | Notifications     |
+------+-------+       +-----------------+      +-------------------+
       ^
       | Read-Only JSON-RPC 2.0 (stdio)
+------+------------------------------------------------------------+
| MCP Server (integrations/mcp/hospital_mcp_server.py)              |
+-------------------------------------------------------------------+
```

---

## 5. Database Schema (SQLite)
1. **`users`**: `id`, `full_name`, `email` (UNIQUE), `phone`, `password_hash`, `role` (`patient` | `admin`), `hospital_id` (nullable FK → `hospitals.id`), `created_at`
2. **`hospitals`**: `id`, `name`, `city`, `address`, `phone`, `email`, `departments`, `emergency_24x7`, `is_active`, `created_at`
3. **`doctors`**: `id`, `hospital_id` (FK → `hospitals.id`), `full_name`, `specialization`, `qualification`, `experience_years`, `consultation_fee`, `avg_consultation_mins`, `available_days`, `start_time`, `end_time`, `is_available`, `created_at`
4. **`appointments`**: `id`, `patient_id` (FK → `users.id`), `hospital_id` (FK → `hospitals.id`), `doctor_id` (FK → `doctors.id`), `appointment_date`, `time_slot`, `reason`, `status`, `created_at`, `updated_at`
5. **`queue_tokens`**: `id`, `appointment_id` (UNIQUE FK → `appointments.id`), `hospital_id`, `doctor_id`, `queue_date`, `token_number`, `token_code`, `status`, `estimated_wait_mins`, `actual_start_time`, `completed_time`, `created_at` — enforces `UNIQUE(doctor_id, queue_date, token_number)`
6. **`ai_chat_logs`**: `id`, `user_id` (nullable FK → `users.id`), `hospital_id` (nullable FK → `hospitals.id`), `user_message`, `ai_response`, `created_at`

---

## 6. Key API Endpoints

| Module | Method & Path | Access | Description |
| :--- | :--- | :--- | :--- |
| Auth | `POST /api/auth/register` | Public | Register a new patient |
| Auth | `POST /api/auth/login` | Public | Authenticate & receive JWT |
| Auth | `GET /api/auth/me` | Authenticated | Current user profile |
| Hospitals | `GET /api/hospitals`, `GET /api/hospitals/{id}` | Public | List/search hospitals |
| Hospitals | `POST /api/hospitals`, `PUT /api/hospitals/{id}` | Admin | Create/update hospital |
| Doctors | `GET /api/doctors`, `GET /api/doctors/{id}` | Public | Search/filter doctors |
| Doctors | `POST /api/doctors`, `PUT /api/doctors/{id}`, `DELETE /api/doctors/{id}` | Admin | Manage doctors |
| Appointments | `POST /api/appointments` | Patient | Book & auto-generate token |
| Appointments | `GET /api/appointments/my` | Authenticated | Patient appointment history |
| Appointments | `PATCH /api/appointments/{id}/cancel` | Owner / Admin | Cancel & update token |
| Queue | `GET /api/queue/live` | Public | Live queue board |
| Queue | `PATCH /api/queue/{token_id}/status` | Admin | Advance/update token status |
| Admin | `GET /api/admin/dashboard` | Admin | Daily hospital OPD statistics |
| AI & RAG | `POST /api/ai/assistant` | Public / Auth | Non-diagnostic hospital assistant |
| AI & RAG | `POST /api/ai/predict-wait-time` | Public | Advisory wait-time estimate |
| AI & RAG | `GET /api/ai/rag/search` | Public | Retrieve FAQ & directory chunks |
| Integrations | `GET /api/integrations/status` | Public | Integration status summary |
| Integrations | `POST /api/integrations/n8n/test` | Admin | Test n8n webhook dispatch |
| Integrations | `POST /api/integrations/openclaw/briefing` | Admin | Run OpenClaw OPD briefing |

Interactive OpenAPI docs are available at `http://localhost:8000/docs` when running the backend.

---

## 7. Setup Instructions

### Option A: Local Development
**Backend:**
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
python seed.py
uvicorn app.main:app --reload
```
**Frontend:**
```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```
- Frontend: `http://localhost:5173`
- Backend Swagger Docs: `http://localhost:8000/docs`
- Seeded Patient: `riya.patil@example.com` / `Patient@123`
- Seeded Admin: `admin@mediqueue.example.com` / `Admin@123`

### Option B: Docker Compose
```powershell
docker compose up --build
```
- Frontend (Nginx): `http://localhost:3000`
- Backend (FastAPI): `http://localhost:8000`

---

## 8. Testing & Verification
Run the automated backend test suite (**17 test cases** covering auth, RBAC, CRUD, booking, cancellation, queue state transitions, wait-time prediction, safety guardrails, mocked Gemini SDK, RAG retrieval, n8n HMAC webhooks, MCP JSON-RPC subprocess tools, and OpenClaw briefing):
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```
Run the automated frontend test suite (**6 Vitest component & integration tests**) and production build check:
```powershell
cd frontend
npm test
npm run build
```

---

## 9. AI & Automation Integrations
See [docs/AI_INTEGRATIONS.md](docs/AI_INTEGRATIONS.md) for detailed configuration, permissions, and honest verification boundaries for Gemini, RAG, n8n, MCP, and OpenClaw.

---

## 10. GitHub Upload & Deployment Checklist
1. Ensure `.env` and `*.db` files are ignored by `.gitignore` (never commit `GEMINI_API_KEY` or `SECRET_KEY`).
2. Initialize and push to GitHub:
   ```powershell
   git init
   git add .
   git commit -m "feat: complete MediQueue AI hospital queue & appointment system"
   git branch -M main
   git remote add origin <your-github-repo-url>
   git push -u origin main
   ```
3. For cloud deployment (Render / Railway / VPS), deploy `backend/Dockerfile` with `SECRET_KEY` and `GEMINI_API_KEY` environment variables, and deploy `frontend/` pointing `VITE_API_BASE_URL` to your backend `/api` URL.
