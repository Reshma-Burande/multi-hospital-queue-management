# Multi-Hospital Queue & Appointment Management System

## Implementation approach

This beginner-friendly full-stack application uses a Vite React single-page frontend and a FastAPI backend. The backend owns all application data and exposes JSON endpoints under `/api`; SQLite stores users, hospitals, doctors, appointments, and queue tokens. A small in-memory bearer-token session layer keeps login simple without adding a third-party authentication dependency. The Vite development server proxies `/api` requests to FastAPI so the browser uses one relative API origin.

The database initializes automatically on backend startup and seeds three hospitals, several doctors, and one demo hospital-admin account. Patients register and log in, browse persisted hospitals and doctors, book confirmed appointments, see their generated queue tokens, and cancel future appointments. The admin dashboard reads all appointments and updates their status; setting an appointment back to Confirmed creates a queue token if one is missing.

## Project structure

- `backend/main.py`: FastAPI application, SQLite schema, seed data, auth helpers, and all requested API endpoints.
- `frontend/src/App.jsx`: React routes, session state, page components, and API calls.
- `frontend/src/styles.css`: responsive healthcare-themed visual system.
- `frontend/public/manus-routes.json`: route manifest for the managed preview.
- `README.md`: beginner setup and demo credentials.

## Design direction

Three possible directions were considered: **Calm Clinical Navigator** (0.06), **Teal Civic Care** (0.08), and **Warm Clinic Ledger** (0.04). The chosen direction is Calm Clinical Navigator.

- **Design movement:** Calm Clinical Navigator blends modern healthcare SaaS dashboards with the spacious clarity of a well-designed clinic wayfinding system.
- **Core principles:** Make the next action obvious, show operational status plainly, use supportive whitespace, and keep patient language reassuring rather than technical.
- **Color philosophy:** White and mist-blue surfaces keep the interface breathable; teal signals care and positive progress; navy anchors trust and readable hierarchy; coral is reserved for cancellation and attention.
- **Layout paradigm:** A slim branded rail on desktop becomes a compact top bar on mobile, with content organized as an asymmetric welcome panel plus practical cards rather than dense dashboard grids.
- **Signature elements:** A rounded teal “care pulse” mark, status pills that read like clinic wristbands, and soft blue appointment cards with a strong left-edge accent.
- **Interaction philosophy:** Forms reveal only relevant choices, server errors are shown inline, and success states confirm what was saved instead of pretending an action worked.
- **Animation:** Use subtle 180–240ms transitions for cards and buttons; avoid motion during clinical status changes and preserve reduced-motion preferences.
- **Typography system:** Use Inter/system sans for body text with strong navy headings, compact uppercase eyebrow labels, and generous line-height for form instructions.
- **Brand essence:** A calm, practical queue companion for patients and hospital teams. Personality: reassuring, organized, human.
- **Brand voice:** Headlines are direct (“Your next visit, in view.”); CTAs are specific (“Book an appointment”); microcopy is supportive (“We’ll keep your queue token here”).
- **Wordmark & logo:** A circular pulse-and-doorway mark beside the “CareRoute” wordmark.
- **Signature brand color:** Deep teal `#0f766e`, used only for primary actions, active navigation, and positive queue signals.
