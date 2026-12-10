"""
MediQueue AI — Controlled Read-Only MCP Server (JSON-RPC 2.0 over stdio)
------------------------------------------------------------------------
Provides AI agents with controlled, read-only access to selected hospital tools:
  1. list_hospitals
  2. search_doctors
  3. get_live_queue
  4. predict_wait_time

Security boundary:
  - Never exposes patient credentials, password hashes, or admin mutation endpoints.
  - Strictly read-only queries against the configured SQLite database.
"""

import json
import os
import sys
from datetime import date
from pathlib import Path
from typing import Any, Dict

BACKEND_DIR = Path(__file__).resolve().parents[2] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

if "DATABASE_URL" not in os.environ:
    db_file = (BACKEND_DIR / "mediqueue.db").as_posix()
    os.environ["DATABASE_URL"] = f"sqlite:///{db_file}"

from app.core.database import SessionLocal  # noqa: E402
import app.models as _models  # noqa: E402, F401
from app.models.doctor import Doctor  # noqa: E402
from app.models.hospital import Hospital  # noqa: E402
from app.models.queue_token import QueueToken  # noqa: E402
from app.services.ai_service import predict_wait_time  # noqa: E402


MCP_TOOLS = [
    {
        "name": "list_hospitals",
        "description": "List active partner hospitals, optionally filtered by city.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "city": {"type": "string", "description": "Optional city name filter"}
            },
        },
    },
    {
        "name": "search_doctors",
        "description": "Search hospital doctors by hospital_id, specialization, or availability.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "hospital_id": {"type": "integer"},
                "specialization": {"type": "string"},
                "available_only": {"type": "boolean", "default": False},
            },
        },
    },
    {
        "name": "get_live_queue",
        "description": "Read anonymized live queue status (token codes and statuses) for a doctor.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "doctor_id": {"type": "integer"},
                "queue_date": {"type": "string", "description": "YYYY-MM-DD (defaults to today)"},
            },
            "required": ["doctor_id"],
        },
    },
    {
        "name": "predict_wait_time",
        "description": "Get advisory estimated wait time separately from actual queue position.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "doctor_id": {"type": "integer"},
                "queue_date": {"type": "string", "description": "YYYY-MM-DD (defaults to today)"},
            },
            "required": ["doctor_id"],
        },
    },
]


def execute_tool(name: str, arguments: Dict[str, Any]) -> Dict[str, Any]:
    db = SessionLocal()
    try:
        if name == "list_hospitals":
            query = db.query(Hospital).filter(Hospital.is_active.is_(True))
            city = arguments.get("city")
            if city:
                query = query.filter(Hospital.city.ilike(f"%{city}%"))
            rows = [
                {
                    "id": h.id,
                    "name": h.name,
                    "city": h.city,
                    "address": h.address,
                    "departments": h.departments,
                    "emergency_24x7": h.emergency_24x7,
                }
                for h in query.all()
            ]
            return {"hospitals": rows}

        if name == "search_doctors":
            query = db.query(Doctor)
            if arguments.get("hospital_id") is not None:
                query = query.filter(Doctor.hospital_id == int(arguments["hospital_id"]))
            if arguments.get("specialization"):
                query = query.filter(
                    Doctor.specialization.ilike(f"%{arguments['specialization']}%")
                )
            if arguments.get("available_only"):
                query = query.filter(Doctor.is_available.is_(True))
            rows = [
                {
                    "id": d.id,
                    "hospital_id": d.hospital_id,
                    "full_name": d.full_name,
                    "specialization": d.specialization,
                    "hours": f"{d.start_time} - {d.end_time}",
                    "consultation_fee": d.consultation_fee,
                    "is_available": d.is_available,
                }
                for d in query.all()
            ]
            return {"doctors": rows}

        if name == "get_live_queue":
            doctor_id = int(arguments["doctor_id"])
            q_date = (
                date.fromisoformat(arguments["queue_date"])
                if arguments.get("queue_date")
                else date.today()
            )
            tokens = (
                db.query(QueueToken)
                .filter(
                    QueueToken.doctor_id == doctor_id,
                    QueueToken.queue_date == q_date,
                )
                .order_by(QueueToken.token_number.asc())
                .all()
            )
            # Patient names are intentionally omitted to respect privacy on MCP tool calls.
            return {
                "doctor_id": doctor_id,
                "queue_date": q_date.isoformat(),
                "tokens": [
                    {
                        "token_code": t.token_code,
                        "status": t.status,
                        "estimated_wait_mins": t.estimated_wait_mins,
                    }
                    for t in tokens
                ],
            }

        if name == "predict_wait_time":
            doctor_id = int(arguments["doctor_id"])
            doctor = db.query(Doctor).filter(Doctor.id == doctor_id).first()
            if not doctor:
                raise ValueError(f"Doctor id {doctor_id} not found")
            q_date = (
                date.fromisoformat(arguments["queue_date"])
                if arguments.get("queue_date")
                else date.today()
            )
            pred = predict_wait_time(db, doctor=doctor, queue_date=q_date)
            return pred.model_dump(mode="json")

        raise KeyError(f"Tool '{name}' is not permitted or does not exist.")
    finally:
        db.close()


def handle_rpc_request(request: Dict[str, Any]) -> Dict[str, Any] | None:
    req_id = request.get("id")
    method = request.get("method")
    params = request.get("params") or {}

    if method == "notifications/initialized":
        return None

    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": "2024-11-05",
                "capabilities": {"tools": {}},
                "serverInfo": {
                    "name": "mediqueue-hospital-mcp",
                    "version": "1.0.0",
                },
            },
        }

    if method == "tools/list":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {"tools": MCP_TOOLS},
        }

    if method == "tools/call":
        tool_name = params.get("name", "")
        arguments = params.get("arguments") or {}
        try:
            output = execute_tool(tool_name, arguments)
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": json.dumps(output)}],
                    "isError": False,
                },
            }
        except KeyError as exc:
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "error": {"code": -32601, "message": str(exc)},
            }
        except Exception as exc:
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "error": {"code": -32602, "message": str(exc)},
            }

    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "error": {"code": -32601, "message": f"Method '{method}' not supported"},
    }


def main() -> None:
    for line in sys.stdin:
        raw = line.strip()
        if not raw:
            continue
        try:
            req = json.loads(raw)
        except json.JSONDecodeError as exc:
            resp = {
                "jsonrpc": "2.0",
                "id": None,
                "error": {"code": -32700, "message": f"Parse error: {exc}"},
            }
            sys.stdout.write(json.dumps(resp) + "\n")
            sys.stdout.flush()
            continue

        resp = handle_rpc_request(req)
        if resp is not None:
            sys.stdout.write(json.dumps(resp) + "\n")
            sys.stdout.flush()


if __name__ == "__main__":
    main()
