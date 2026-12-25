import base64, hashlib, hmac, os, secrets, struct, time
import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from .config import get_settings

ph = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2)  # Argon2id defaults in argon2-cffi
ROLES = ["viewer", "analyst", "editor", "admin", "owner"]
ROLE_RANK = {r: i for i, r in enumerate(ROLES)}


def hash_password(pw: str) -> str:
    return ph.hash(pw)


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return ph.verify(hashed, pw)
    except (VerifyMismatchError, Exception):
        return False


def make_access_token(user_id: str, org_id: str, role: str) -> str:
    s = get_settings()
    now = int(time.time())
    return jwt.encode({"sub": user_id, "org": org_id, "role": role, "iat": now,
                       "exp": now + s.access_ttl_min * 60, "typ": "access"},
                      s.jwt_secret, algorithm="HS256")


def decode_access_token(token: str) -> dict:
    return jwt.decode(token, get_settings().jwt_secret, algorithms=["HS256"])


def make_mfa_challenge(user_id: str) -> str:
    s = get_settings(); now = int(time.time())
    return jwt.encode({"sub": user_id, "iat": now, "exp": now + 300, "typ": "mfa"}, s.jwt_secret, algorithm="HS256")


def decode_mfa_challenge(token: str) -> dict:
    d = jwt.decode(token, get_settings().jwt_secret, algorithms=["HS256"])
    if d.get("typ") != "mfa":
        raise jwt.InvalidTokenError("not mfa challenge")
    return d


def new_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def sha256_hex(v: str) -> str:
    return hashlib.sha256(v.encode()).hexdigest()


# --- TOTP (RFC 6238, stdlib) ---
def new_totp_secret() -> str:
    return base64.b32encode(os.urandom(20)).decode().rstrip("=")


def totp_code(secret: str, at: int | None = None, digits: int = 6) -> str:
    key = base64.b32decode(secret + "=" * (-len(secret) % 8))
    counter = int((at or time.time()) // 30)
    digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    o = digest[-1] & 0x0F
    code = (struct.unpack(">I", digest[o:o + 4])[0] & 0x7FFFFFFF) % (10 ** digits)
    return str(code).zfill(digits)


def verify_totp(secret: str, code: str) -> bool:
    if not secret or not code:
        return False
    t = int(time.time())
    return any(hmac.compare_digest(totp_code(secret, t + d * 30), code.strip()) for d in (-1, 0, 1))


def totp_uri(secret: str, email: str) -> str:
    return f"otpauth://totp/CiteVault:{email}?secret={secret}&issuer=CiteVault&digits=6&period=30"


def verify_hmac_sha256(secret: str, body: bytes, signature: str) -> bool:
    if not secret or not signature:
        return False
    expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    sig = signature.strip().removeprefix("sha256=")
    return hmac.compare_digest(expected, sig)
