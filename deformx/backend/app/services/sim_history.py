import json
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

from app.core.config import get_settings

_LOCK = threading.Lock()


def _history_file() -> Path:
    settings = get_settings()
    sim_dir = settings.storage_path / "simulations"
    sim_dir.mkdir(parents=True, exist_ok=True)
    return sim_dir / "history.json"


def _read_all_unlocked(path: Path) -> List[Dict[str, Any]]:
    if not path.exists():
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except Exception:
        return []


def _write_all_unlocked(path: Path, records: List[Dict[str, Any]]) -> None:
    path.write_text(json.dumps(records, indent=2), encoding="utf-8")


def list_simulation_history() -> List[Dict[str, Any]]:
    path = _history_file()
    with _LOCK:
        records = _read_all_unlocked(path)
    return sorted(records, key=lambda r: r.get("created_at", ""), reverse=True)


def record_simulation(entry: Dict[str, Any]) -> Dict[str, Any]:
    path = _history_file()
    record = {
        "id": str(uuid.uuid4())[:8],
        "created_at": datetime.now(timezone.utc).isoformat(),
        "status": "completed",
        **entry,
    }
    with _LOCK:
        records = _read_all_unlocked(path)
        records.insert(0, record)
        # Keep most recent 500 records
        _write_all_unlocked(path, records[:500])
    return record


def delete_simulation(sim_id: str) -> bool:
    path = _history_file()
    with _LOCK:
        records = _read_all_unlocked(path)
        filtered = [r for r in records if r.get("id") != sim_id]
        if len(filtered) == len(records):
            return False
        _write_all_unlocked(path, filtered)
        return True


def clear_simulation_history() -> int:
    path = _history_file()
    with _LOCK:
        records = _read_all_unlocked(path)
        count = len(records)
        _write_all_unlocked(path, [])
        return count
