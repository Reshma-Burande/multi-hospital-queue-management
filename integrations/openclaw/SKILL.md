# OpenClaw Administrative Automation Workflow

## Purpose
Automates hospital OPD queue monitoring by detecting doctors whose waiting queue exceeds a configurable threshold (`bottleneck_threshold`, default `3`) and generating an actionable operational briefing for hospital administrators.

## Permissions & Security Scope
- Requires an authenticated **Administrator JWT** (`role = "admin"`).
- Hospital-scoped administrators are automatically restricted to their assigned `hospital_id`.
- Cannot read patient passwords, delete patient records, or generate medical diagnoses.

## Execution Endpoint
- `POST /api/integrations/openclaw/briefing`
- Optional `"notify_n8n": true` forwards the briefing summary to `N8N_WEBHOOK_URL` as event `openclaw.admin_briefing`.
