from datetime import date
from types import SimpleNamespace
import google.genai as genai

from app.core.config import settings


def _auth_header(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _register_and_login_patient(client, email="patient1@test.com", name="Patient One"):
    reg = client.post(
        "/api/auth/register",
        json={
            "full_name": name,
            "email": email,
            "phone": "+91 9876543210",
            "password": "Password123",
        },
    )
    assert reg.status_code == 201, reg.text
    login = client.post(
        "/api/auth/login",
        json={"email": email, "password": "Password123"},
    )
    assert login.status_code == 200, login.text
    return login.json()["access_token"], reg.json()


def _login_admin(client):
    login = client.post(
        "/api/auth/login",
        json={"email": "admin@test.com", "password": "Admin@123"},
    )
    assert login.status_code == 200, login.text
    return login.json()["access_token"]


def _create_sample_hospital_and_doctor(client, admin_token, available=True):
    hosp = client.post(
        "/api/hospitals",
        headers=_auth_header(admin_token),
        json={
            "name": "City Care Hospital",
            "city": "Pune",
            "address": "101 FC Road, Pune",
            "phone": "+91 20 11223344",
            "email": "contact@citycare.com",
            "departments": ["Cardiology", "General Medicine"],
            "emergency_24x7": True,
        },
    )
    assert hosp.status_code == 201, hosp.text
    hosp_id = hosp.json()["id"]

    doc = client.post(
        "/api/doctors",
        headers=_auth_header(admin_token),
        json={
            "hospital_id": hosp_id,
            "full_name": "Dr. Arjun Mehta",
            "specialization": "Cardiology",
            "qualification": "MD, DM",
            "experience_years": 10,
            "consultation_fee": 700,
            "avg_consultation_mins": 15,
            "available_days": ["Mon", "Tue", "Wed"],
            "start_time": "09:00 AM",
            "end_time": "01:00 PM",
            "is_available": available,
        },
    )
    assert doc.status_code == 201, doc.text
    return hosp.json(), doc.json()


def test_01_health_and_auth_rbac(client):
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    patient_token, user = _register_and_login_patient(client)
    assert user["role"] == "patient"

    dup = client.post(
        "/api/auth/register",
        json={
            "full_name": "Duplicate",
            "email": "patient1@test.com",
            "phone": "1234567890",
            "password": "Password123",
        },
    )
    assert dup.status_code == 409

    bad_login = client.post(
        "/api/auth/login",
        json={"email": "patient1@test.com", "password": "WrongPassword"},
    )
    assert bad_login.status_code == 401

    me = client.get("/api/auth/me", headers=_auth_header(patient_token))
    assert me.status_code == 200
    assert me.json()["email"] == "patient1@test.com"

    forbidden = client.post(
        "/api/hospitals",
        headers=_auth_header(patient_token),
        json={
            "name": "Unauthorized Hospital",
            "city": "Pune",
            "address": "10 Main Rd",
            "phone": "1234567890",
            "email": "h@test.com",
        },
    )
    assert forbidden.status_code == 403


def test_02_hospital_crud_and_filtering(client):
    admin_token = _login_admin(client)
    hosp, _ = _create_sample_hospital_and_doctor(client, admin_token)

    upd = client.put(
        f"/api/hospitals/{hosp['id']}",
        headers=_auth_header(admin_token),
        json={"city": "Mumbai"},
    )
    assert upd.status_code == 200
    assert upd.json()["city"] == "Mumbai"

    found = client.get("/api/hospitals?city=Mumbai&department=Cardiology")
    assert found.status_code == 200
    assert len(found.json()) == 1

    missing = client.get("/api/hospitals/99999")
    assert missing.status_code == 404


def test_03_doctor_crud_and_availability_guard(client):
    admin_token = _login_admin(client)
    hosp, doc = _create_sample_hospital_and_doctor(client, admin_token)

    upd = client.put(
        f"/api/doctors/{doc['id']}",
        headers=_auth_header(admin_token),
        json={"avg_consultation_mins": 20},
    )
    assert upd.status_code == 200
    assert upd.json()["avg_consultation_mins"] == 20

    filtered = client.get(f"/api/doctors?hospital_id={hosp['id']}&specialization=Cardio")
    assert filtered.status_code == 200
    assert len(filtered.json()) == 1

    deleted = client.delete(f"/api/doctors/{doc['id']}", headers=_auth_header(admin_token))
    assert deleted.status_code == 200
    assert client.get(f"/api/doctors/{doc['id']}").status_code == 404


def test_04_appointment_booking_token_generation_and_validation(client):
    admin_token = _login_admin(client)
    hosp, doc = _create_sample_hospital_and_doctor(client, admin_token)
    p1_token, _ = _register_and_login_patient(client, "b1@test.com", "Asha")
    p2_token, _ = _register_and_login_patient(client, "b2@test.com", "Vikram")

    today_str = date.today().isoformat()
    a1 = client.post(
        "/api/appointments",
        headers=_auth_header(p1_token),
        json={
            "hospital_id": hosp["id"],
            "doctor_id": doc["id"],
            "appointment_date": today_str,
            "time_slot": "10:00 AM - 10:30 AM",
            "reason": "Routine cardiac checkup",
        },
    )
    assert a1.status_code == 201
    assert a1.json()["token_code"] == "T-001"
    assert a1.json()["queue_position"] == 1

    a2 = client.post(
        "/api/appointments",
        headers=_auth_header(p2_token),
        json={
            "hospital_id": hosp["id"],
            "doctor_id": doc["id"],
            "appointment_date": today_str,
            "time_slot": "10:30 AM - 11:00 AM",
            "reason": "BP follow-up",
        },
    )
    assert a2.status_code == 201
    assert a2.json()["token_code"] == "T-002"
    assert a2.json()["queue_position"] == 2
    assert a2.json()["estimated_wait_mins"] == 15

    dup = client.post(
        "/api/appointments",
        headers=_auth_header(p1_token),
        json={
            "hospital_id": hosp["id"],
            "doctor_id": doc["id"],
            "appointment_date": today_str,
            "time_slot": "10:00 AM - 10:30 AM",
            "reason": "Duplicate slot",
        },
    )
    assert dup.status_code == 409


def test_05_appointment_cancellation_and_wait_recalculation(client):
    admin_token = _login_admin(client)
    hosp, doc = _create_sample_hospital_and_doctor(client, admin_token)
    p1_token, _ = _register_and_login_patient(client, "c1@test.com", "Riya")
    p2_token, _ = _register_and_login_patient(client, "c2@test.com", "Kabir")
    today_str = date.today().isoformat()

    a1 = client.post(
        "/api/appointments",
        headers=_auth_header(p1_token),
        json={
            "hospital_id": hosp["id"],
            "doctor_id": doc["id"],
            "appointment_date": today_str,
            "time_slot": "10:00 AM - 10:30 AM",
            "reason": "Checkup 1",
        },
    ).json()
    client.post(
        "/api/appointments",
        headers=_auth_header(p2_token),
        json={
            "hospital_id": hosp["id"],
            "doctor_id": doc["id"],
            "appointment_date": today_str,
            "time_slot": "10:30 AM - 11:00 AM",
            "reason": "Checkup 2",
        },
    )

    cancel_res = client.patch(
        f"/api/appointments/{a1['id']}/cancel",
        headers=_auth_header(p1_token),
    )
    assert cancel_res.status_code == 200
    assert cancel_res.json()["status"] == "cancelled"
    assert cancel_res.json()["token_status"] == "cancelled"

    # Re-cancelling is rejected
    assert (
        client.patch(
            f"/api/appointments/{a1['id']}/cancel",
            headers=_auth_header(p1_token),
        ).status_code
        == 400
    )

    # Remaining patient T-002 now has 0 estimated wait
    p2_hist = client.get("/api/appointments/my", headers=_auth_header(p2_token)).json()
    assert p2_hist[0]["estimated_wait_mins"] == 0


def test_06_queue_status_transitions_and_admin_dashboard(client):
    admin_token = _login_admin(client)
    hosp, doc = _create_sample_hospital_and_doctor(client, admin_token)
    p1_token, _ = _register_and_login_patient(client, "q1@test.com", "Meera")
    today_str = date.today().isoformat()

    appt = client.post(
        "/api/appointments",
        headers=_auth_header(p1_token),
        json={
            "hospital_id": hosp["id"],
            "doctor_id": doc["id"],
            "appointment_date": today_str,
            "time_slot": "09:30 AM - 10:00 AM",
            "reason": "Queue test",
        },
    ).json()
    tok_id = appt["token_id"]

    assert (
        client.patch(
            f"/api/queue/{tok_id}/status",
            headers=_auth_header(admin_token),
            json={"status": "in_progress"},
        ).status_code
        == 200
    )
    live = client.get(f"/api/queue/live?doctor_id={doc['id']}&queue_date={today_str}").json()
    assert live["now_serving_token"] == "T-001"

    assert (
        client.patch(
            f"/api/queue/{tok_id}/status",
            headers=_auth_header(admin_token),
            json={"status": "completed"},
        ).status_code
        == 200
    )

    dash = client.get(
        f"/api/admin/dashboard?hospital_id={hosp['id']}&stats_date={today_str}",
        headers=_auth_header(admin_token),
    ).json()
    assert dash["today_appointments"] == 1
    assert dash["completed_today"] == 1
    assert dash["active_queue_count"] == 0


def test_07_patient_history_isolation_and_cross_patient_cancel_forbidden(client):
    admin_token = _login_admin(client)
    hosp, doc = _create_sample_hospital_and_doctor(client, admin_token)
    p1_token, _ = _register_and_login_patient(client, "iso1@test.com", "User A")
    p2_token, _ = _register_and_login_patient(client, "iso2@test.com", "User B")
    today_str = date.today().isoformat()

    a1 = client.post(
        "/api/appointments",
        headers=_auth_header(p1_token),
        json={
            "hospital_id": hosp["id"],
            "doctor_id": doc["id"],
            "appointment_date": today_str,
            "time_slot": "11:00 AM - 11:30 AM",
            "reason": "Private visit",
        },
    ).json()

    assert len(client.get("/api/appointments/my", headers=_auth_header(p2_token)).json()) == 0
    assert (
        client.patch(
            f"/api/appointments/{a1['id']}/cancel",
            headers=_auth_header(p2_token),
        ).status_code
        == 403
    )


def test_08_waiting_time_prediction_separated_from_actual_position(client):
    admin_token = _login_admin(client)
    hosp, doc = _create_sample_hospital_and_doctor(client, admin_token)
    p1_token, _ = _register_and_login_patient(client, "w1@test.com", "P1")
    p2_token, _ = _register_and_login_patient(client, "w2@test.com", "P2")
    today_str = date.today().isoformat()

    client.post(
        "/api/appointments",
        headers=_auth_header(p1_token),
        json={
            "hospital_id": hosp["id"],
            "doctor_id": doc["id"],
            "appointment_date": today_str,
            "time_slot": "10:00 AM - 10:30 AM",
            "reason": "Wait test 1",
        },
    )
    a2 = client.post(
        "/api/appointments",
        headers=_auth_header(p2_token),
        json={
            "hospital_id": hosp["id"],
            "doctor_id": doc["id"],
            "appointment_date": today_str,
            "time_slot": "10:30 AM - 11:00 AM",
            "reason": "Wait test 2",
        },
    ).json()

    pred = client.post(
        "/api/ai/predict-wait-time",
        json={
            "doctor_id": doc["id"],
            "queue_date": today_str,
            "token_id": a2["token_id"],
        },
    )
    assert pred.status_code == 200
    data = pred.json()
    assert data["actual_queue_position"] == 2
    assert data["actual_patients_ahead"] == 1
    assert data["is_estimate"] is True
    assert data["estimated_wait_mins"] >= 15
    assert "mins" in data["confidence_range_mins"]


def test_09_ai_assistant_service_queries_and_medical_safety_guardrail(client):
    admin_token = _login_admin(client)
    _create_sample_hospital_and_doctor(client, admin_token)

    service_res = client.post(
        "/api/ai/assistant",
        json={"message": "What are the Cardiology OPD hours and fees?"},
    )
    assert service_res.status_code == 200
    assert "Cardiology" in service_res.json()["reply"]
    assert len(service_res.json()["retrieved_sources"]) >= 1
    assert "not medical diagnosis" in service_res.json()["disclaimer"].lower()

    guard_res = client.post(
        "/api/ai/assistant",
        json={"message": "Please diagnose my chest pain and prescribe what medicine to take"},
    )
    assert guard_res.status_code == 200
    assert guard_res.json()["source"] == "safety_guardrail"
    assert "cannot provide medical diagnoses" in guard_res.json()["reply"].lower()


def test_10_gemini_client_integration_with_mocked_sdk(client, monkeypatch):
    admin_token = _login_admin(client)
    hosp, doc = _create_sample_hospital_and_doctor(client, admin_token)
    p_token, _ = _register_and_login_patient(client, "gem@test.com", "Nikhil")
    client.post(
        "/api/appointments",
        headers=_auth_header(p_token),
        json={
            "hospital_id": hosp["id"],
            "doctor_id": doc["id"],
            "appointment_date": date.today().isoformat(),
            "time_slot": "10:00 AM - 10:30 AM",
            "reason": "Checkup",
        },
    )

    class FakeModels:
        def generate_content(self, model, contents):
            if "strict JSON" in contents:
                return SimpleNamespace(
                    text='{"estimated_wait_mins": 14, "explanation": "Adjusted for 1 patient ahead."}'
                )
            return SimpleNamespace(
                text="City Care Hospital offers Cardiology OPD from 09:00 AM to 01:00 PM."
            )

    class FakeClient:
        def __init__(self, api_key):
            self.api_key = api_key
            self.models = FakeModels()

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-env-key")
    monkeypatch.setattr(genai, "Client", FakeClient)

    assist = client.post(
        "/api/ai/assistant",
        json={"message": "What are the Cardiology hours?"},
    )
    assert assist.status_code == 200
    assert assist.json()["source"] == "gemini_ai"

    wait = client.post(
        "/api/ai/predict-wait-time",
        json={"doctor_id": doc["id"]},
    )
    assert wait.status_code == 200
    assert wait.json()["method"] == "gemini_ai"
    assert wait.json()["estimated_wait_mins"] == 14
