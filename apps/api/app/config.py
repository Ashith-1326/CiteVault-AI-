import os
from functools import lru_cache


def _normalize_db(url: str) -> str:
    # Neon / Render hand out postgres:// or postgresql:// ; SQLAlchemy async needs +asyncpg.
    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://"):]
    if url.startswith("postgresql+asyncpg://"):
        # asyncpg does not accept libpq sslmode/channel_binding params; translate sslmode.
        from urllib.parse import urlparse, parse_qsl, urlencode, urlunparse
        p = urlparse(url)
        q = dict(parse_qsl(p.query))
        sslmode = q.pop("sslmode", None)
        q.pop("channel_binding", None)
        if sslmode and sslmode != "disable":
            q.setdefault("ssl", "require")
        url = urlunparse(p._replace(query=urlencode(q)))
    if url.startswith("sqlite://") and "+aiosqlite" not in url:
        url = url.replace("sqlite://", "sqlite+aiosqlite://", 1)
    return url


class Settings:
    def __init__(self):
        self.app_env = os.getenv("APP_ENV", "development")
        self.database_url = _normalize_db(os.getenv("DATABASE_URL", "sqlite+aiosqlite:///./citevault.db"))
        self.redis_url = os.getenv("REDIS_URL", "memory://")  # memory = in-process cache/ratelimit
        self.jwt_secret = os.getenv("JWT_SECRET", "dev-only-change-me-citevault-secret-32chars")
        self.cookie_secure = os.getenv("COOKIE_SECURE", "true" if self.app_env == "production" else "false").lower() == "true"
        self.access_ttl_min = int(os.getenv("ACCESS_TTL_MIN", "30"))
        self.refresh_ttl_days = int(os.getenv("REFRESH_TTL_DAYS", "14"))
        self.embedding_provider = os.getenv("EMBEDDING_PROVIDER", "local")  # local|openai|gemini|ollama
        self.llm_provider = os.getenv("LLM_PROVIDER", "extractive")  # extractive|openai|gemini|ollama
        self.openai_api_key = os.getenv("OPENAI_API_KEY", "")
        self.gemini_api_key = os.getenv("GEMINI_API_KEY", "")
        self.ollama_base_url = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
        self.razorpay_key_id = os.getenv("RAZORPAY_KEY_ID", "")
        self.razorpay_key_secret = os.getenv("RAZORPAY_KEY_SECRET", "")
        self.razorpay_webhook_secret = os.getenv("RAZORPAY_WEBHOOK_SECRET", "")
        self.stripe_secret_key = os.getenv("STRIPE_SECRET_KEY", "")
        self.stripe_webhook_secret = os.getenv("STRIPE_WEBHOOK_SECRET", "")
        self.bundle_signing_key = os.getenv("BUNDLE_SIGNING_PRIVATE_KEY", "")  # base64 raw 32-byte Ed25519 seed
        self.supplier_state_code = os.getenv("SUPPLIER_STATE_CODE", "29")  # Karnataka
        self.supplier_gstin = os.getenv("SUPPLIER_GSTIN", "")
        self.max_upload_mb = int(os.getenv("MAX_UPLOAD_MB", "25"))
        self.cors_origins = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",") if o.strip()]

    @property
    def is_production(self):
        return self.app_env == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()
