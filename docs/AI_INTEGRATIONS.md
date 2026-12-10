# AI & Automation Integrations Guide

This document details the modular AI and automation integrations implemented in **MediQueue AI**, including configuration, API connections, permissions, testing, and honest verification scope.

---

## 1. Google Gemini API Integration
- **Modules:** [ai_service.py](file:///c:/Users/Reshma%20Burande/OneDrive/Desktop/activity%201%20project%20college/backend/app/services/ai_service.py), [ai.py](file:///c:/Users/Reshma%20Burande/OneDrive/Desktop/activity%201%20project%20college/backend/app/routers/ai.py)
- **Configuration (`backend/.env`):**
  - `GEMINI_API_KEY=<your-google-ai-studio-key>` (stored strictly on backend, never in `frontend/`)
  - `GEMINI_MODEL=gemini-2.5-flash`
- **API Connections:**
  - `POST /api/ai/assistant` — General hospital service queries grounded with RAG + SQLite directory.
  - `POST /api/ai/predict-wait-time` — Advisory waiting-time prediction (`is_estimate: true`) strictly separated from `actual_queue_position` and `actual_patients_ahead`.
- **Permissions & Safety:**
  - Open to patients and visitors for general hospital service questions; blocks medical diagnoses, prescriptions, and treatment recommendations (`source: "safety_guardrail"`).

---

## 2. RAG-Based Retrieval (Hospital FAQs & Service Info)
- **Modules:** [rag_service.py](file:///c:/Users/Reshma%20Burande/OneDrive/Desktop/activity%201%20project%20college/backend/app/integrations/rag_service.py), [hospital_faqs.json](file:///c:/Users/Reshma%20Burande/OneDrive/Desktop/activity%201%20project%20college/backend/data/hospital_faqs.json)
- **How It Works:** Combines 8 structured hospital FAQ documents with live SQLite `hospitals` and `doctors` records, then scores and ranks chunks via TF-IDF cosine similarity.
- **API Connection:** `GET /api/ai/rag/search?query=...&hospital_id=...&top_k=3` (also injected automatically into `POST /api/ai/assistant`).
- **Permissions:** Read-only access to public FAQ documents and non-sensitive hospital/doctor directory fields.

---

## 3. n8n Workflow Automation (Notifications & Queue Alerts)
- **Modules:** [n8n_webhook.py](file:///c:/Users/Reshma%20Burande/OneDrive/Desktop/activity%201%20project%20college/backend/app/integrations/n8n_webhook.py), [hospital_notifications_workflow.json](file:///c:/Users/Reshma%20Burande/OneDrive/Desktop/activity%201%20project%20college/integrations/n8n/hospital_notifications_workflow.json)
- **Configuration (`backend/.env`):**
  - `N8N_WEBHOOK_URL=http://localhost:5678/webhook/mediqueue-events`
  - `N8N_WEBHOOK_SECRET=<optional-hmac-secret>`
  - `N8N_TIMEOUT_SECONDS=3.0`
- **API Connections & Events:**
  - Automatic non-blocking outbound `POST` on `appointment.booked`, `appointment.cancelled`, and `queue.status_updated`.
  - Admin test trigger: `POST /api/integrations/n8n/test`.
- **Permissions & Security:**
  - Outbound webhook signs JSON payloads with `X-MediQueue-Signature` (HMAC-SHA256) when `N8N_WEBHOOK_SECRET` is set.
  - Admin JWT required for manual test trigger (`POST /api/integrations/n8n/test`).

---

## 4. MCP (Model Context Protocol) Server Integration
- **Module:** [hospital_mcp_server.py](file:///c:/Users/Reshma%20Burande/OneDrive/Desktop/activity%201%20project%20college/integrations/mcp/hospital_mcp_server.py)
- **Configuration:** Set `DATABASE_URL` (defaults to `backend/mediqueue.db`) and launch via stdio (`python integrations/mcp/hospital_mcp_server.py`).
- **Protocol & Controlled Tools:** JSON-RPC 2.0 over `stdio` (`initialize`, `tools/list`, `tools/call`):
  1. `list_hospitals`
  2. `search_doctors`
  3. `get_live_queue` *(anonymized — patient names omitted)*
  4. `predict_wait_time`
- **Permissions:** Strictly read-only. No write/delete tools, user credentials, or patient PII are exposed; unpermitted tool calls return JSON-RPC error `-32601`.

---

## 5. OpenClaw Administrative Automation Agent
- **Modules:** [openclaw_service.py](file:///c:/Users/Reshma%20Burande/OneDrive/Desktop/activity%201%20project%20college/backend/app/integrations/openclaw_service.py), [openclaw_manifest.json](file:///c:/Users/Reshma%20Burande/OneDrive/Desktop/activity%201%20project%20college/integrations/openclaw/openclaw_manifest.json), [SKILL.md](file:///c:/Users/Reshma%20Burande/OneDrive/Desktop/activity%201%20project%20college/integrations/openclaw/SKILL.md)
- **Workflow:** Daily OPD Queue Bottleneck Monitor & Operational Briefing (`POST /api/integrations/openclaw/briefing`, also wired into [AdminDashboardPage.jsx](file:///c:/Users/Reshma%20Burande/OneDrive/Desktop/activity%201%20project%20college/frontend/src/pages/AdminDashboardPage.jsx)).
- **Permissions:** Requires Admin JWT (`role = "admin"`). Hospital-scoped admins are restricted to their assigned `hospital_id`. Disallowed from modifying patient medical records or giving medical advice.

---

## 6. Testing & Verification Scope
Run all backend and integration tests:
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

| Integration | Verified Locally | Requires External Service / Key |
| :--- | :--- | :--- |
| **RAG Retrieval** | Real TF-IDF ranking against `hospital_faqs.json` + SQLite (`test_12`) | — |
| **MCP Server** | Real `stdio` subprocess JSON-RPC 2.0 execution + tool restriction (`test_14`, `test_16`) | External MCP client host (optional) |
| **OpenClaw Briefing** | Real RBAC + SQLite bottleneck detection + Admin UI (`test_15`) | External OpenClaw scheduler daemon (optional) |
| **n8n Webhooks** | Event dispatch on book/cancel/queue + HMAC signature via mocked HTTP (`test_13`, `test_17`) | Running n8n instance (`N8N_WEBHOOK_URL`) |
| **Gemini API** | Mocked `google.genai.Client` + safety guardrail + fallback (`test_09`, `test_10`) | Live `GEMINI_API_KEY` in `backend/.env` |
