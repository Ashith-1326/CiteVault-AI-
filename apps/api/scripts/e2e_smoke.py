"""E2E smoke: seed -> login -> upload -> cited query -> abstain -> eval.
Runs in-process against a throwaway SQLite DB (or set DATABASE_URL)."""
import os, sys, tempfile
os.environ.setdefault("DATABASE_URL", f"sqlite+aiosqlite:///{tempfile.mkdtemp()}/smoke.db")
os.environ.setdefault("SEED_DEMO", "true")
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from fastapi.testclient import TestClient
from app.main import app

H = {"X-Requested-With": "XMLHttpRequest"}


def main():
    with TestClient(app) as c:
        assert c.get("/healthz").json()["status"] == "ok"
        login = c.post("/api/v1/auth/login", headers=H,
                       json={"email": "demo@citevault.dev", "password": "citevault-demo"})
        assert login.status_code == 200, login.text
        print("login ok:", login.json()["org"]["name"], login.json()["role"])
        coll = c.get("/api/v1/collections").json()[0]
        up = c.post("/api/v1/documents/upload", headers=H,
                    files={"file": ("smoke.md", b"# Smoke\n\nThe smoke test codename is Mango and the window is 45 minutes.", "text/markdown")},
                    data={"collection_id": coll["id"]})
        assert up.status_code == 201, up.text
        print("upload ok:", up.json()["title"], up.json()["chunk_count"], "chunks")
        q = c.post("/api/v1/query", headers=H, json={"question": "What is the smoke test codename?"})
        body = q.json()
        assert not body["abstained"] and "Mango" in body["answer"] and body["citations"], body
        print("cited query ok:", body["answer"], "| trace", body["trace_id"][:8],
              "| ₹", body["cost_inr"], "|", body["latency_ms"], "ms")
        a = c.post("/api/v1/query", headers=H,
                   json={"question": "What is the Martian cargo drone airspeed velocity?"})
        assert a.json()["abstained"] is True, a.text
        print("abstention ok:", a.json()["answer"][:90])
        dataset = c.get("/api/v1/evals/datasets").json()[0]
        run = c.post("/api/v1/evals/run", headers=H, json={"dataset_id": dataset["id"]})
        assert run.status_code == 200, run.text
        print("eval ok:", run.json()["metrics"])
    print("SMOKE PASSED")


if __name__ == "__main__":
    main()
