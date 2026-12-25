import os, tempfile
_tmp = tempfile.mkdtemp(prefix="citevault-test-")
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{_tmp}/test.db"
os.environ["SEED_DEMO"] = "true"
os.environ["WEBHOOK_SECRET_NOTION"] = "notion-test-secret"
os.environ.pop("WEBHOOK_SECRET_CONFLUENCE", None)
os.environ.pop("RAZORPAY_WEBHOOK_SECRET", None)
os.environ.pop("STRIPE_SECRET_KEY", None)
DB_PATH = f"{_tmp}/test.db"

import pytest
from fastapi.testclient import TestClient
from app.main import app

H = {"X-Requested-With": "XMLHttpRequest"}


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture()
def demo(client):
    r = client.post("/api/v1/auth/login", json={"email": "demo@citevault.dev", "password": "citevault-demo"}, headers=H)
    assert r.status_code == 200, r.text
    return r.json()
