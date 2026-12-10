import json
import os
import subprocess
import sys
from datetime import date
from pathlib import Path
import httpx

from app.core.config import settings
from tests.test_api_workflow import (
    _auth_header,
    _create_sample_hospital_and_doctor,
    _login_admin,
    _register_and_login_patient,
)


def test_11_integrations_status_endpoint(client):
    res = client.get("/api/integrations/status")
    assert res.status_code == 200
    data = res.json()
    assert data["rag"]["enabled"] is True
    assert data["rag"]["static_faq_count"] >= 8
    assert data["n8n"]["workflow_template_present"] is True
    assert data["mcp"]["server_script_present"] is True
    assert data["openclaw"]["manifest_present"] is True


def test_12_rag_retrieval_endpoint_and_ranking(client):
    admin_token = _login_admin(client)
    _create_sample_hospital_and_doctor(client, admin_token)

    res = client.get("/api/ai/rag/search", params={"query": "cancel appointment token", "top_k": 3})
    assert res.status_code == 200
    items = res.json()
    assert len(items) >= 1
    assert any(item["id"] == "faq-cancellation" for item in items)
    assert all(item["score"] > 0 for item in items)


def test_13_n8n_webhook_dispatch_and_hmac_signature(client, monkeypatch):
    admin_token = _login_admin(client)
    captured = []

    class FakeResponse:
        status_code = 200
        is_success = True

    def fake_post(url, content, headers, timeout):
        captured.append({"url": url, "body": json.loads(content), "headers": headers})
        return FakeResponse()

    monkeypatch.setattr(settings, "N8N_WEBHOOK_URL", "http://localhost:5678/webhook/mediqueue-events")
    monkeypatch.setattr(settings, "N8N_WEBHOOK_SECRET", "super-secret-hmac")
    monkeypatch.setattr(httpx, "post", fake_post)

    res = client.post("/api/integrations/n8n/test", headers=_auth_header(admin_token))
    assert res.status_code == 200
    assert res.json()["dispatched"] is True
    assert len(captured) == 1
    assert captured[0]["body"]["event"] == "integration.test"
    assert "X-MediQueue-Signature" in captured[0]["headers"]


def test_14_mcp_controlled_tools_protocol(test_db_session):
    mcp_dir = Path(__file__).resolve().parents[2] / "integrations" / "mcp"
    if str(mcp_dir) not in sys.path:
        sys.path.insert(0, str(mcp_dir))

    import hospital_mcp_server as mcp_srv

    # Point MCP server SessionLocal at the isolated test SQLite session
    monkey_session_maker = lambda: test_db_session
    mcp_srv.SessionLocal = monkey_session_maker
    # Prevent test_db_session.close() from detaching fixture
    original_close = test_db_session.close
    test_db_session.close = lambda: None
    try:
        init_resp = mcp_srv.handle_rpc_request({"jsonrpc": "2.0", "id": 1, "method": "initialize"})
        assert init_resp["result"]["serverInfo"]["name"] == "mediqueue-hospital-mcp"

        tools_resp = mcp_srv.handle_rpc_request({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
        tool_names = [t["name"] for t in tools_resp["result"]["tools"]]
        assert set(tool_names) == {"list_hospitals", "search_doctors", "get_live_queue", "predict_wait_time"}

        call_resp = mcp_srv.handle_rpc_request(
            {
                "jsonrpc": "2.0",
                "id": 3,
                "method": "tools/call",
                "params": {"name": "list_hospitals", "arguments": {}},
            }
        )
        assert call_resp["result"]["isError"] is False

        denied_resp = mcp_srv.handle_rpc_request(
            {
                "jsonrpc": "2.0",
                "id": 4,
                "method": "tools/call",
                "params": {"name": "delete_all_patients", "arguments": {}},
            }
        )
        assert denied_resp["error"]["code"] == -32601
    finally:
        test_db_session.close = original_close


def test_15_openclaw_admin_briefing_workflow(client):
    admin_token = _login_admin(client)
    hosp, doc = _create_sample_hospital_and_doctor(client, admin_token)
    p1_token, _ = _register_and_login_patient(client, "oc1@test.com", "P1")
    p2_token, _ = _register_and_login_patient(client, "oc2@test.com", "P2")
    today_str = date.today().isoformat()

    for idx, tok in enumerate((p1_token, p2_token)):
        client.post(
            "/api/appointments",
            headers=_auth_header(tok),
            json={
                "hospital_id": hosp["id"],
                "doctor_id": doc["id"],
                "appointment_date": today_str,
                "time_slot": f"1{idx}:00 AM - 1{idx}:30 AM",
                "reason": "OPD visit",
            },
        )

    # Patient forbidden
    assert (
        client.post(
            "/api/integrations/openclaw/briefing",
            headers=_auth_header(p1_token),
            json={"hospital_id": hosp["id"], "bottleneck_threshold": 2},
        ).status_code
        == 403
    )

    # Admin succeeds and detects bottleneck (>= 2 waiting)
    res = client.post(
        "/api/integrations/openclaw/briefing",
        headers=_auth_header(admin_token),
        json={"hospital_id": hosp["id"], "bottleneck_threshold": 2},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["agent"] == "openclaw-opd-ops"
    assert len(data["bottlenecks"]) == 1
    assert data["bottlenecks"][0]["doctor_id"] == doc["id"]


def test_16_mcp_stdio_subprocess_execution(tmp_path):
    """Spawn hospital_mcp_server.py over real stdin/stdout JSON-RPC 2.0."""
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from app.core.database import Base
    import app.models as _models  # noqa: F401
    from app.models.hospital import Hospital

    db_file = tmp_path / "mcp_subproc.db"
    db_url = f"sqlite:///{db_file.as_posix()}"
    engine = create_engine(db_url, connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    with Session() as db:
        db.add(
            Hospital(
                name="MCP Verified Hospital",
                city="Pune",
                address="10 MCP Way",
                phone="+91 20 1234 5678",
                email="mcp@test.com",
                departments="Cardiology",
            )
        )
        db.commit()
    engine.dispose()

    mcp_script = Path(__file__).resolve().parents[2] / "integrations" / "mcp" / "hospital_mcp_server.py"
    env = os.environ.copy()
    env["DATABASE_URL"] = db_url

    requests = "\n".join(
        [
            json.dumps({"jsonrpc": "2.0", "id": 1, "method": "initialize"}),
            json.dumps({"jsonrpc": "2.0", "id": 2, "method": "tools/list"}),
            json.dumps(
                {
                    "jsonrpc": "2.0",
                    "id": 3,
                    "method": "tools/call",
                    "params": {"name": "list_hospitals", "arguments": {"city": "Pune"}},
                }
            ),
        ]
    ) + "\n"

    proc = subprocess.run(
        [sys.executable, str(mcp_script)],
        input=requests,
        text=True,
        capture_output=True,
        env=env,
        timeout=15,
        check=True,
    )
    lines = [json.loads(line) for line in proc.stdout.strip().splitlines() if line.strip()]
    assert len(lines) == 3
    assert lines[0]["result"]["serverInfo"]["name"] == "mediqueue-hospital-mcp"
    assert len(lines[1]["result"]["tools"]) == 4
    payload = json.loads(lines[2]["result"]["content"][0]["text"])
    assert payload["hospitals"][0]["name"] == "MCP Verified Hospital"


def test_17_n8n_events_fired_on_booking_cancel_and_queue_update(client, monkeypatch):
    admin_token = _login_admin(client)
    hosp, doc = _create_sample_hospital_and_doctor(client, admin_token)
    p_token, _ = _register_and_login_patient(client, "n8nflow@test.com", "N8N Tester")
    dispatched_events = []

    class FakeResponse:
        status_code = 200
        is_success = True

    def fake_post(url, content, headers, timeout):
        dispatched_events.append(json.loads(content)["event"])
        return FakeResponse()

    monkeypatch.setattr(settings, "N8N_WEBHOOK_URL", "http://localhost:5678/webhook/mediqueue-events")
    monkeypatch.setattr(httpx, "post", fake_post)

    appt = client.post(
        "/api/appointments",
        headers=_auth_header(p_token),
        json={
            "hospital_id": hosp["id"],
            "doctor_id": doc["id"],
            "appointment_date": date.today().isoformat(),
            "time_slot": "10:00 AM - 10:30 AM",
            "reason": "Webhook lifecycle test",
        },
    ).json()

    client.patch(
        f"/api/queue/{appt['token_id']}/status",
        headers=_auth_header(admin_token),
        json={"status": "called"},
    )
    client.patch(
        f"/api/appointments/{appt['id']}/cancel",
        headers=_auth_header(p_token),
    )

    assert dispatched_events == [
        "appointment.booked",
        "queue.status_updated",
        "appointment.cancelled",
    ]
