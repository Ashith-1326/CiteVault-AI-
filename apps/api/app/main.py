import asyncio, base64, hashlib, hmac, ipaddress, json, os, re, secrets, socket, time
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

import httpx
import jwt as pyjwt
from fastapi import FastAPI, Depends, Request, Response, HTTPException, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select, func, delete
from sqlalchemy.ext.asyncio import AsyncSession

from . import models as m
from . import rag, services
from .config import get_settings
from .db import get_db, init_db, SessionLocal, engine
from .security import (hash_password, verify_password, make_access_token, decode_access_token,
                       make_mfa_challenge, decode_mfa_challenge, new_refresh_token, sha256_hex,
                       new_totp_secret, verify_totp, totp_uri, verify_hmac_sha256, ROLE_RANK)

settings = get_settings()


@asynccontextmanager
async def lifespan(app):
    await init_db()
    if os.getenv("SEED_DEMO", "true").lower() == "true":
        from .seed import seed_demo
        await seed_demo()
    yield


app = FastAPI(title="CiteVault AI API", version="1.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])

CSRF_EXEMPT = ("/api/v1/auth/login", "/api/v1/auth/register", "/api/v1/auth/mfa/verify",
               "/api/v1/auth/refresh", "/api/v1/billing/razorpay/webhook",
               "/api/v1/billing/stripe/webhook", "/api/v1/webhooks/")


@app.middleware("http")
async def csrf_guard(request: Request, call_next):
    """Cookie-authenticated mutations require a custom header (CSRF defence;
    SameSite=Strict cookies are the first layer). Bearer/API-key calls exempt."""
    if (request.method in ("POST", "PUT", "PATCH", "DELETE")
            and request.url.path.startswith("/api/v1")
            and not request.url.path.startswith(CSRF_EXEMPT)
            and request.cookies.get("cv_access")
            and not request.headers.get("authorization")
            and not request.headers.get("x-requested-with")):
        return JSONResponse({"detail": "Missing X-Requested-With header (CSRF protection)"}, status_code=403)
    return await call_next(request)


# ---------------- auth principal ----------------
class Principal:
    def __init__(self, user, org, role, group_ids=None, via="cookie"):
        self.user, self.org, self.role = user, org, role
        self.group_ids = group_ids or []
        self.via = via

    def require(self, min_role: str):
        if ROLE_RANK.get(self.role, -1) < ROLE_RANK[min_role]:
            raise HTTPException(403, f"Requires role {min_role} or above (you are {self.role})")


async def principal(request: Request, db: AsyncSession = Depends(get_db)) -> Principal:
    auth = request.headers.get("authorization", "")
    api_key = request.headers.get("x-api-key", "") or (auth[7:] if auth.lower().startswith("bearer cv_live_") else "")
    if api_key.startswith("cv_live_"):
        row = (await db.execute(select(m.ApiKey).where(
            m.ApiKey.key_hash == sha256_hex(api_key), m.ApiKey.revoked.is_(False)))).scalar_one_or_none()
        if not row:
            raise HTTPException(401, "Invalid API key")
        org = await db.get(m.Org, row.org_id)
        row.last_used_at = datetime.now(timezone.utc); await db.commit()
        pseudo = m.User(id=f"apikey:{row.id}", email=f"api-key:{row.name}", name=row.name, password_hash="")
        return Principal(pseudo, org, row.role, via="api_key")
    token = request.cookies.get("cv_access") or (auth[7:] if auth.lower().startswith("bearer ") else "")
    if not token:
        raise HTTPException(401, "Not authenticated")
    try:
        claims = decode_access_token(token)
    except pyjwt.PyJWTError:
        raise HTTPException(401, "Invalid or expired access token")
    user = await db.get(m.User, claims["sub"])
    org = await db.get(m.Org, claims["org"])
    if not user or not org:
        raise HTTPException(401, "Session principal no longer exists")
    membership = (await db.execute(select(m.Membership).where(
        m.Membership.org_id == org.id, m.Membership.user_id == user.id))).scalar_one_or_none()
    if not membership:
        raise HTTPException(403, "Not a member of this organisation")
    groups = await services.user_group_ids(db, user.id)
    return Principal(user, org, membership.role, groups, via="cookie" if request.cookies.get("cv_access") else "bearer")


def user_json(u): return {"id": u.id, "email": u.email, "name": u.name, "totp_enabled": bool(u.totp_enabled)}
def org_json(o): return {"id": o.id, "name": o.name, "slug": o.slug, "plan": o.plan,
                         "monthly_budget_inr": o.monthly_budget_inr}
def collection_json(c, doc_count=0): return {"id": c.id, "org_id": c.org_id, "name": c.name,
    "description": c.description, "document_count": doc_count,
    "created_at": c.created_at.isoformat() if c.created_at else None}
def document_json(d): return {"id": d.id, "org_id": d.org_id, "collection_id": d.collection_id,
    "title": d.title, "source_type": d.source_type, "source_url": d.source_url, "mime": d.mime,
    "sha256": d.sha256, "version": d.version, "status": d.status, "needs_ocr": d.needs_ocr,
    "redact_pii": d.redact_pii, "pii_redactions": d.pii_redactions, "injection_flags": d.injection_flags,
    "chunk_count": d.chunk_count, "deleted_at": d.deleted_at.isoformat() if d.deleted_at else None,
    "created_at": d.created_at.isoformat() if d.created_at else None}
def invoice_json(i): return {"id": i.id, "number": i.number, "plan": i.plan,
    "subtotal_paise": i.subtotal_paise, "gst_paise": i.gst_paise, "cgst_paise": i.cgst_paise,
    "sgst_paise": i.sgst_paise, "igst_paise": i.igst_paise, "total_paise": i.total_paise,
    "total_inr": i.total_paise / 100, "currency": i.currency, "status": i.status, "gstin": i.gstin,
    "place_of_supply": i.place_of_supply, "payment_ref": i.payment_ref,
    "created_at": i.created_at.isoformat() if i.created_at else None}


async def issue_session(db, response: Response, user, org, role):
    access = make_access_token(user.id, org.id, role)
    refresh = new_refresh_token()
    db.add(m.SessionRow(user_id=user.id, org_id=org.id, refresh_hash=sha256_hex(refresh),
                        expires_at=datetime.now(timezone.utc) + timedelta(days=settings.refresh_ttl_days)))
    await db.commit()
    kw = dict(httponly=True, samesite="strict", secure=settings.cookie_secure, path="/")
    response.set_cookie("cv_access", access, max_age=settings.access_ttl_min * 60, **kw)
    response.set_cookie("cv_refresh", refresh, max_age=settings.refresh_ttl_days * 86400, **kw)
    return access


def slugify(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or "org"
    return f"{base}-{secrets.token_hex(3)}"


class RegisterIn(BaseModel):
    email: str; password: str = Field(min_length=8); name: str = ""; org_name: str = ""


class LoginIn(BaseModel):
    email: str; password: str


@app.post("/api/v1/auth/register", status_code=201)
async def register(body: RegisterIn, response: Response, db: AsyncSession = Depends(get_db)):
    email = body.email.strip().lower()
    if (await db.execute(select(m.User).where(m.User.email == email))).scalar_one_or_none():
        raise HTTPException(409, "Email already registered")
    org = m.Org(name=body.org_name or f"{body.name or email.split('@')[0]}'s Workspace",
                slug=slugify(body.org_name or email.split("@")[0]))
    user = m.User(email=email, name=body.name, password_hash=hash_password(body.password))
    db.add_all([org, user]); await db.flush()
    db.add(m.Membership(org_id=org.id, user_id=user.id, role="owner"))
    await services.audit(db, org.id, email, "auth.register", {})
    await db.commit()
    await issue_session(db, response, user, org, "owner")
    return {"user": user_json(user), "org": org_json(org), "role": "owner"}


@app.post("/api/v1/auth/login")
async def login(body: LoginIn, response: Response, db: AsyncSession = Depends(get_db)):
    email = body.email.strip().lower()
    user = (await db.execute(select(m.User).where(m.User.email == email))).scalar_one_or_none()
    if user and user.locked_until and user.locked_until > datetime.now(timezone.utc):
        raise HTTPException(429, "Account temporarily locked after failed attempts; try again later")
    if not user or not verify_password(body.password, user.password_hash):
        if user:
            user.failed_logins += 1
            if user.failed_logins >= 5:  # exponential backoff: 1, 2, 4... minutes
                user.locked_until = datetime.now(timezone.utc) + timedelta(
                    minutes=min(60, 2 ** (user.failed_logins - 5)))
            await db.commit()
        raise HTTPException(401, "Invalid email or password")
    user.failed_logins = 0; user.locked_until = None; await db.commit()
    if user.totp_enabled:
        return {"mfa_required": True, "challenge": make_mfa_challenge(user.id)}
    membership = (await db.execute(select(m.Membership).where(m.Membership.user_id == user.id))).scalars().first()
    org = await db.get(m.Org, membership.org_id)
    await issue_session(db, response, user, org, membership.role)
    return {"user": user_json(user), "org": org_json(org), "role": membership.role, "mfa_required": False}


class MfaVerifyIn(BaseModel):
    challenge: str; code: str


@app.post("/api/v1/auth/mfa/verify")
async def mfa_verify(body: MfaVerifyIn, response: Response, db: AsyncSession = Depends(get_db)):
    try:
        claims = decode_mfa_challenge(body.challenge)
    except pyjwt.PyJWTError:
        raise HTTPException(401, "Invalid or expired MFA challenge")
    user = await db.get(m.User, claims["sub"])
    if not user or not verify_totp(user.totp_secret, body.code):
        raise HTTPException(401, "Invalid TOTP code")
    membership = (await db.execute(select(m.Membership).where(m.Membership.user_id == user.id))).scalars().first()
    org = await db.get(m.Org, membership.org_id)
    await issue_session(db, response, user, org, membership.role)
    return {"user": user_json(user), "org": org_json(org), "role": membership.role}


@app.post("/api/v1/auth/refresh")
async def refresh(request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    token = request.cookies.get("cv_refresh", "")
    row = (await db.execute(select(m.SessionRow).where(
        m.SessionRow.refresh_hash == sha256_hex(token), m.SessionRow.revoked.is_(False)))).scalar_one_or_none() if token else None
    if not row or row.expires_at < datetime.now(timezone.utc):
        raise HTTPException(401, "Invalid or expired refresh session")
    row.revoked = True  # rotation: old refresh token is single-use
    user = await db.get(m.User, row.user_id); org = await db.get(m.Org, row.org_id)
    membership = (await db.execute(select(m.Membership).where(
        m.Membership.org_id == org.id, m.Membership.user_id == user.id))).scalar_one_or_none()
    await db.commit()
    await issue_session(db, response, user, org, membership.role)
    return {"user": user_json(user), "org": org_json(org), "role": membership.role}


@app.post("/api/v1/auth/logout")
async def logout(request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    token = request.cookies.get("cv_refresh", "")
    if token:
        row = (await db.execute(select(m.SessionRow).where(
            m.SessionRow.refresh_hash == sha256_hex(token)))).scalar_one_or_none()
        if row:
            row.revoked = True; await db.commit()
    response.delete_cookie("cv_access", path="/"); response.delete_cookie("cv_refresh", path="/")
    return {"ok": True}


@app.get("/api/v1/auth/me")
async def me(p: Principal = Depends(principal)):
    return {"user": user_json(p.user), "org": org_json(p.org), "role": p.role}


@app.post("/api/v1/auth/mfa/enroll")
async def mfa_enroll(p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    user = await db.get(m.User, p.user.id)
    user.totp_secret = new_totp_secret(); await db.commit()
    return {"secret": user.totp_secret, "otpauth_uri": totp_uri(user.totp_secret, user.email)}


class CodeIn(BaseModel):
    code: str


@app.post("/api/v1/auth/mfa/verify-enroll")
async def mfa_verify_enroll(body: CodeIn, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    user = await db.get(m.User, p.user.id)
    if not verify_totp(user.totp_secret, body.code):
        raise HTTPException(401, "Invalid TOTP code")
    user.totp_enabled = True; await db.commit()
    return {"ok": True, "totp_enabled": True}


@app.post("/api/v1/auth/mfa/disable")
async def mfa_disable(body: CodeIn, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    user = await db.get(m.User, p.user.id)
    if user.totp_enabled and not verify_totp(user.totp_secret, body.code):
        raise HTTPException(401, "Invalid TOTP code")
    user.totp_enabled = False; user.totp_secret = ""; await db.commit()
    return {"ok": True, "totp_enabled": False}


# ---------------- collections + ACL + groups ----------------
class CollectionIn(BaseModel):
    name: str; description: str = ""


@app.get("/api/v1/collections")
async def list_collections(p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    accessible = await services.accessible_collection_ids(db, p.org.id, p.user.id, p.role, p.group_ids)
    rows = (await db.execute(select(m.Collection).where(
        m.Collection.org_id == p.org.id, m.Collection.id.in_(accessible or ["-"])))).scalars().all()
    counts = dict((await db.execute(select(m.Document.collection_id, func.count(m.Document.id)).where(
        m.Document.org_id == p.org.id, m.Document.deleted_at.is_(None))
        .group_by(m.Document.collection_id))).all())
    return [collection_json(c, counts.get(c.id, 0)) for c in rows]


@app.post("/api/v1/collections", status_code=201)
async def create_collection(body: CollectionIn, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("editor")
    coll = m.Collection(org_id=p.org.id, name=body.name, description=body.description, created_by=p.user.id)
    db.add(coll); await db.commit(); await db.refresh(coll)
    return collection_json(coll)


async def _get_collection(db, p, collection_id, min_role="viewer"):
    p.require(min_role)
    coll = await db.get(m.Collection, collection_id)
    if not coll or coll.org_id != p.org.id:
        raise HTTPException(404, "Collection not found")
    if not await services.collection_accessible(db, coll, p.user.id, p.role, p.group_ids):
        raise HTTPException(403, "No access to this collection")
    return coll


@app.get("/api/v1/collections/{collection_id}")
async def get_collection(collection_id: str, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    coll = await _get_collection(db, p, collection_id)
    count = (await db.execute(select(func.count(m.Document.id)).where(
        m.Document.collection_id == coll.id, m.Document.deleted_at.is_(None)))).scalar()
    return collection_json(coll, count)


@app.patch("/api/v1/collections/{collection_id}")
async def patch_collection(collection_id: str, body: CollectionIn, p: Principal = Depends(principal),
                           db: AsyncSession = Depends(get_db)):
    coll = await _get_collection(db, p, collection_id, "editor")
    coll.name, coll.description = body.name, body.description
    await db.commit()
    return collection_json(coll)


@app.delete("/api/v1/collections/{collection_id}")
async def delete_collection(collection_id: str, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    coll = await _get_collection(db, p, collection_id, "admin")
    doc_ids = list((await db.execute(select(m.Document.id).where(m.Document.collection_id == coll.id))).scalars().all())
    await db.execute(delete(m.Chunk).where(m.Chunk.collection_id == coll.id))
    if doc_ids:
        await db.execute(delete(m.DocumentACL).where(m.DocumentACL.document_id.in_(doc_ids)))
    await db.execute(delete(m.Document).where(m.Document.collection_id == coll.id))
    await db.execute(delete(m.CollectionACL).where(m.CollectionACL.collection_id == coll.id))
    await db.delete(coll)
    await services.invalidate_cache(db, p.org.id)
    await services.audit(db, p.org.id, p.user.email, "collection.delete", {"collection_id": collection_id})
    await db.commit()
    return {"ok": True}


class AclIn(BaseModel):
    group_ids: list[str] = []; user_ids: list[str] = []; roles: list[str] = []


@app.get("/api/v1/collections/{collection_id}/acl")
async def get_acl(collection_id: str, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    coll = await _get_collection(db, p, collection_id, "admin")
    rows = (await db.execute(select(m.CollectionACL).where(m.CollectionACL.collection_id == coll.id))).scalars().all()
    return {"collection_id": coll.id,
            "group_ids": [r.principal_id for r in rows if r.principal_type == "group"],
            "user_ids": [r.principal_id for r in rows if r.principal_type == "user"],
            "roles": [r.principal_id for r in rows if r.principal_type == "role"]}


@app.put("/api/v1/collections/{collection_id}/acl")
async def put_acl(collection_id: str, body: AclIn, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    coll = await _get_collection(db, p, collection_id, "admin")
    await db.execute(delete(m.CollectionACL).where(m.CollectionACL.collection_id == coll.id))
    for kind, ids in (("group", body.group_ids), ("user", body.user_ids), ("role", body.roles)):
        for pid in ids:
            db.add(m.CollectionACL(collection_id=coll.id, principal_type=kind, principal_id=pid))
    await services.invalidate_cache(db, p.org.id)
    await services.audit(db, p.org.id, p.user.email, "collection.acl.update",
                         {"collection_id": coll.id, **body.model_dump()})
    await db.commit()
    return await get_acl(collection_id, p, db)


class GroupIn(BaseModel):
    name: str; user_ids: list[str] = []


@app.get("/api/v1/groups")
async def list_groups(p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(m.Group).where(m.Group.org_id == p.org.id))).scalars().all()
    out = []
    for g in rows:
        members = list((await db.execute(select(m.GroupMember.user_id).where(m.GroupMember.group_id == g.id))).scalars().all())
        out.append({"id": g.id, "name": g.name, "user_ids": members})
    return out


@app.post("/api/v1/groups", status_code=201)
async def create_group(body: GroupIn, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("admin")
    g = m.Group(org_id=p.org.id, name=body.name); db.add(g); await db.flush()
    for uid_ in body.user_ids:
        db.add(m.GroupMember(group_id=g.id, user_id=uid_))
    await db.commit()
    return {"id": g.id, "name": g.name, "user_ids": body.user_ids}


# ---------------- documents + jobs ----------------
@app.get("/api/v1/documents")
async def list_documents(collection_id: str | None = None, p: Principal = Depends(principal),
                         db: AsyncSession = Depends(get_db)):
    accessible = await services.accessible_collection_ids(db, p.org.id, p.user.id, p.role, p.group_ids)
    q = select(m.Document).where(m.Document.org_id == p.org.id, m.Document.deleted_at.is_(None),
                                 m.Document.collection_id.in_(accessible or ["-"]))
    if collection_id:
        q = q.where(m.Document.collection_id == collection_id)
    rows = (await db.execute(q.order_by(m.Document.created_at.desc()))).scalars().all()
    return [document_json(d) for d in rows]


@app.post("/api/v1/documents/upload", status_code=201)
async def upload_document(file: UploadFile = File(...), collection_id: str = Form(...),
                          redact_pii: bool = Form(False), title: str = Form(""),
                          p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    coll = await _get_collection(db, p, collection_id, "editor")
    ext = "." + (file.filename or "").rsplit(".", 1)[-1].lower()
    if ext not in rag.SUPPORTED_EXT:
        raise HTTPException(415, f"Unsupported file type {ext}; supported: {sorted(rag.SUPPORTED_EXT)}")
    data = await file.read()
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, f"File exceeds {settings.max_upload_mb} MB limit")
    doc_title = title or re.sub(r"\.[^.]+$", "", file.filename or "Untitled")
    try:
        doc, deduped = await services.ingest_document(
            db, org_id=p.org.id, collection_id=coll.id, title=doc_title, data=data,
            filename=file.filename or "upload.txt", redact=redact_pii, created_by=p.user.id)
    except Exception as exc:
        raise HTTPException(422, f"Could not parse document: {exc}")
    await services.audit(db, p.org.id, p.user.email, "document.upload",
                         {"document_id": doc.id, "deduped": deduped, "redact_pii": redact_pii})
    await db.commit()
    return {**document_json(doc), "deduped": deduped}


async def _ssrf_checked_fetch(url: str) -> tuple[bytes, str]:
    for _ in range(4):
        parsed = urlparse(url)
        if parsed.scheme not in ("http", "https") or not parsed.hostname:
            raise HTTPException(422, "Only http/https URLs are allowed")
        host = parsed.hostname
        try:
            infos = await asyncio.to_thread(socket.getaddrinfo, host, None)
        except socket.gaierror:
            raise HTTPException(422, f"Cannot resolve host {host}")
        for info in infos:
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
                raise HTTPException(422, "URL resolves to a non-public address (SSRF guard)")
        async with httpx.AsyncClient(timeout=20, follow_redirects=False) as client:
            resp = await client.get(url, headers={"User-Agent": "CiteVault-Ingest/1.0"})
        if resp.status_code in (301, 302, 303, 307, 308) and resp.headers.get("location"):
            url = str(httpx.URL(url).join(resp.headers["location"])); continue
        if resp.status_code != 200:
            raise HTTPException(422, f"Fetch failed with HTTP {resp.status_code}")
        if len(resp.content) > settings.max_upload_mb * 1024 * 1024:
            raise HTTPException(413, "Remote document too large")
        return resp.content, resp.headers.get("content-type", "")
    raise HTTPException(422, "Too many redirects")


class UrlIn(BaseModel):
    collection_id: str; url: str; redact_pii: bool = False; title: str = ""


@app.post("/api/v1/documents/url", status_code=201)
async def ingest_url(body: UrlIn, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    coll = await _get_collection(db, p, body.collection_id, "editor")
    data, content_type = await _ssrf_checked_fetch(body.url)
    path = urlparse(body.url).path
    filename = path.rsplit("/", 1)[-1] or "page.html"
    if "." not in filename:
        filename += ".pdf" if "pdf" in content_type else ".html"
    if "." + filename.rsplit(".", 1)[-1].lower() not in rag.SUPPORTED_EXT:
        raise HTTPException(415, "Remote document type not supported")
    doc, deduped = await services.ingest_document(
        db, org_id=p.org.id, collection_id=coll.id, title=body.title or filename,
        data=data, filename=filename, source_type="url", source_url=body.url,
        redact=body.redact_pii, created_by=p.user.id)
    return {**document_json(doc), "deduped": deduped}


@app.get("/api/v1/documents/{document_id}")
async def get_document(document_id: str, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    doc = await db.get(m.Document, document_id)
    if not doc or doc.org_id != p.org.id or doc.deleted_at:
        raise HTTPException(404, "Document not found")
    await _get_collection(db, p, doc.collection_id)
    chunks = (await db.execute(select(m.Chunk).where(m.Chunk.document_id == doc.id)
                               .order_by(m.Chunk.ordinal))).scalars().all()
    return {**document_json(doc), "elements": doc.elements or [],
            "chunks": [{"id": c.id, "ordinal": c.ordinal, "text": c.text,
                        "contextual_text": c.contextual_text, "parent_text": c.parent_text,
                        "section": c.section, "page": c.page, "heading_path": c.heading_path,
                        "token_count": c.token_count} for c in chunks]}


@app.delete("/api/v1/documents/{document_id}")
async def delete_document(document_id: str, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("editor")
    doc = await db.get(m.Document, document_id)
    if not doc or doc.org_id != p.org.id or doc.deleted_at:
        raise HTTPException(404, "Document not found")
    doc.deleted_at = datetime.now(timezone.utc); doc.status = "deleted"
    await services.invalidate_cache(db, p.org.id)
    await services.audit(db, p.org.id, p.user.email, "document.delete", {"document_id": doc.id})
    await db.commit()
    return {"ok": True, "soft_deleted": True}


@app.post("/api/v1/documents/{document_id}/reindex")
async def reindex(document_id: str, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("editor")
    doc = await db.get(m.Document, document_id)
    if not doc or doc.org_id != p.org.id or doc.deleted_at:
        raise HTTPException(404, "Document not found")
    count = await services.reindex_document(db, doc)
    return {"ok": True, "document_id": doc.id, "chunk_count": count}


@app.get("/api/v1/jobs")
async def list_jobs(p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(m.Job).where(m.Job.org_id == p.org.id)
                             .order_by(m.Job.created_at.desc()).limit(100))).scalars().all()
    return [{"id": j.id, "kind": j.kind, "status": j.status, "detail": j.detail, "error": j.error,
             "created_at": j.created_at.isoformat() if j.created_at else None} for j in rows]


# ---------------- query + traces ----------------
class QueryIn(BaseModel):
    question: str = Field(min_length=2)
    collection_ids: list[str] | None = None
    stream: bool = False


async def _run(p, db, body: QueryIn):
    try:
        result = await services.run_query(db, org=p.org, user_id=p.user.id, role=p.role,
                                          question=body.question, collection_ids=body.collection_ids)
    except services.BudgetExceeded as exc:
        raise HTTPException(402, str(exc))
    result.pop("_selected", None); result.pop("_candidates", None)
    return services.public_query_result(result)


@app.post("/api/v1/query")
async def query(body: QueryIn, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("viewer")
    return await _run(p, db, body)


@app.post("/api/v1/query/stream")
async def query_stream(body: QueryIn, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("viewer")
    result = await _run(p, db, body)

    async def events():
        for st in result["stages"]:
            yield f"event: stage\ndata: {json.dumps(st)}\n\n"
        for word in re.findall(r"\S+\s*", result["answer"]):
            yield f"event: token\ndata: {json.dumps({'token': word})}\n\n"
        yield f"event: final\ndata: {json.dumps(result)}\n\n"
    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


def trace_json(t, full=False):
    base = {"id": t.id, "question": t.question, "answer": t.answer, "abstained": t.abstained,
            "confidence": t.confidence, "intent": t.intent, "citations": t.citations,
            "latency_ms": t.latency_ms, "cost_inr": t.cost_inr, "cached": t.cached,
            "created_at": t.created_at.isoformat() if t.created_at else None}
    if full:
        base.update({"rewrites": t.rewrites, "chunks": t.chunks, "stages": t.stages,
                     "latency_breakdown": t.latency_breakdown, "tokens_in": t.tokens_in,
                     "tokens_out": t.tokens_out})
    return base


@app.get("/api/v1/traces")
async def list_traces(p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("analyst")
    rows = (await db.execute(select(m.Trace).where(m.Trace.org_id == p.org.id)
                             .order_by(m.Trace.created_at.desc()).limit(100))).scalars().all()
    return [trace_json(t) for t in rows]


@app.get("/api/v1/traces/{trace_id}")
async def get_trace(trace_id: str, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("analyst")
    t = await db.get(m.Trace, trace_id)
    if not t or t.org_id != p.org.id:
        raise HTTPException(404, "Trace not found")
    return trace_json(t, full=True)


# ---------------- evals ----------------
class DatasetIn(BaseModel):
    name: str; description: str = ""


class EvalItemIn(BaseModel):
    question: str; expected_answer: str = ""; expected_keywords: list[str] = []
    expected_document_title: str = ""; should_abstain: bool = False


@app.get("/api/v1/evals/datasets")
async def list_datasets(p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("analyst")
    rows = (await db.execute(select(m.EvalDataset).where(m.EvalDataset.org_id == p.org.id))).scalars().all()
    out = []
    for d in rows:
        count = (await db.execute(select(func.count(m.EvalItem.id)).where(m.EvalItem.dataset_id == d.id))).scalar()
        out.append({"id": d.id, "name": d.name, "description": d.description, "item_count": count})
    return out


@app.post("/api/v1/evals/datasets", status_code=201)
async def create_dataset(body: DatasetIn, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("analyst")
    d = m.EvalDataset(org_id=p.org.id, name=body.name, description=body.description)
    db.add(d); await db.commit(); await db.refresh(d)
    return {"id": d.id, "name": d.name, "description": d.description, "item_count": 0}


@app.post("/api/v1/evals/datasets/{dataset_id}/items", status_code=201)
async def add_eval_item(dataset_id: str, body: EvalItemIn, p: Principal = Depends(principal),
                        db: AsyncSession = Depends(get_db)):
    p.require("analyst")
    d = await db.get(m.EvalDataset, dataset_id)
    if not d or d.org_id != p.org.id:
        raise HTTPException(404, "Dataset not found")
    item = m.EvalItem(dataset_id=d.id, org_id=p.org.id, **body.model_dump())
    db.add(item); await db.commit(); await db.refresh(item)
    return {"id": item.id, "dataset_id": d.id, **body.model_dump()}


class EvalRunIn(BaseModel):
    dataset_id: str


@app.post("/api/v1/evals/run")
async def run_eval(body: EvalRunIn, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("analyst")
    d = await db.get(m.EvalDataset, body.dataset_id)
    if not d or d.org_id != p.org.id:
        raise HTTPException(404, "Dataset not found")
    try:
        run = await services.run_evals(db, org=p.org, user_id=p.user.id, role=p.role, dataset=d)
    except services.BudgetExceeded as exc:
        raise HTTPException(402, str(exc))
    return {"id": run.id, "dataset_id": run.dataset_id, "metrics": run.metrics, "results": run.results,
            "created_at": run.created_at.isoformat() if run.created_at else None}


@app.get("/api/v1/evals/runs")
async def list_eval_runs(p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("analyst")
    rows = (await db.execute(select(m.EvalRun).where(m.EvalRun.org_id == p.org.id)
                             .order_by(m.EvalRun.created_at.desc()).limit(50))).scalars().all()
    return [{"id": r.id, "dataset_id": r.dataset_id, "metrics": r.metrics, "results": r.results,
             "created_at": r.created_at.isoformat() if r.created_at else None} for r in rows]


# ---------------- billing ----------------
@app.get("/api/v1/billing/plans")
async def billing_plans():
    return services.PLANS


@app.get("/api/v1/billing/overview")
async def billing_overview(p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("admin")
    month_start = datetime.now(timezone.utc).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    spent = (await db.execute(select(func.coalesce(func.sum(m.Trace.cost_inr), 0.0)).where(
        m.Trace.org_id == p.org.id, m.Trace.created_at >= month_start))).scalar() or 0.0
    queries = (await db.execute(select(func.count(m.Trace.id)).where(
        m.Trace.org_id == p.org.id, m.Trace.created_at >= month_start))).scalar()
    return {"plan": services.PLAN_BY_ID.get(p.org.plan), "current_plan": p.org.plan,
            "monthly_budget_inr": p.org.monthly_budget_inr, "spent_inr": round(float(spent), 2),
            "queries_this_month": queries,
            "profile": {"billing_name": p.org.billing_name, "billing_email": p.org.billing_email,
                        "gstin": p.org.gstin, "state_code": p.org.state_code,
                        "billing_address": p.org.billing_address},
            "razorpay_configured": bool(settings.razorpay_key_id),
            "stripe_configured": bool(settings.stripe_secret_key)}


@app.get("/api/v1/billing/invoices")
async def billing_invoices(p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("admin")
    rows = (await db.execute(select(m.Invoice).where(m.Invoice.org_id == p.org.id)
                             .order_by(m.Invoice.created_at.desc()))).scalars().all()
    return [invoice_json(i) for i in rows]


class BillingProfileIn(BaseModel):
    billing_name: str = ""; billing_email: str = ""; gstin: str = ""
    state_code: str = ""; billing_address: str = ""; monthly_budget_inr: float | None = None


@app.put("/api/v1/billing/profile")
async def billing_profile(body: BillingProfileIn, p: Principal = Depends(principal),
                          db: AsyncSession = Depends(get_db)):
    p.require("admin")
    if body.gstin and not re.match(r"^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$", body.gstin):
        raise HTTPException(422, "Invalid GSTIN format")
    org = await db.get(m.Org, p.org.id)
    for field in ("billing_name", "billing_email", "gstin", "state_code", "billing_address"):
        setattr(org, field, getattr(body, field))
    if body.monthly_budget_inr is not None:
        org.monthly_budget_inr = body.monthly_budget_inr
    await db.commit()
    return {"ok": True, "profile": {"billing_name": org.billing_name, "billing_email": org.billing_email,
                                    "gstin": org.gstin, "state_code": org.state_code,
                                    "billing_address": org.billing_address},
            "monthly_budget_inr": org.monthly_budget_inr}


class PlanIn(BaseModel):
    plan: str


def _plan_or_422(plan_id: str):
    plan = services.PLAN_BY_ID.get(plan_id)
    if not plan:
        raise HTTPException(422, f"Unknown plan {plan_id}")
    return plan


@app.post("/api/v1/billing/razorpay/order")
async def razorpay_order(body: PlanIn, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("admin")
    plan = _plan_or_422(body.plan)
    amount = plan["price_paise"] + round(plan["price_paise"] * 0.18)  # incl. GST
    order = m.PaymentOrder(org_id=p.org.id, provider="razorpay", plan=body.plan, amount_paise=amount)
    if settings.razorpay_key_id and settings.razorpay_key_secret:
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.post("https://api.razorpay.com/v1/orders",
                                     auth=(settings.razorpay_key_id, settings.razorpay_key_secret),
                                     json={"amount": amount, "currency": "INR",
                                           "receipt": f"cv-{p.org.id[:8]}-{int(time.time())}",
                                           "notes": {"org_id": p.org.id, "plan": body.plan}})
        if resp.status_code >= 400:
            raise HTTPException(502, f"Razorpay order failed: {resp.text[:200]}")
        order.provider_order_id = resp.json()["id"]
        mode = "live"
    elif settings.is_production:
        raise HTTPException(503, "Razorpay is not configured (RAZORPAY_KEY_ID/SECRET missing)")
    else:
        order.provider_order_id = f"order_local_{secrets.token_hex(8)}"
        mode = "local_simulation"  # dev only; production fails closed above
    db.add(order); await db.commit(); await db.refresh(order)
    return {"order_id": order.id, "razorpay_order_id": order.provider_order_id,
            "key_id": settings.razorpay_key_id or None, "amount_paise": amount,
            "currency": "INR", "plan": body.plan, "mode": mode}


class RazorpayVerifyIn(BaseModel):
    razorpay_order_id: str; razorpay_payment_id: str; razorpay_signature: str = ""


@app.post("/api/v1/billing/razorpay/verify")
async def razorpay_verify(body: RazorpayVerifyIn, p: Principal = Depends(principal),
                          db: AsyncSession = Depends(get_db)):
    p.require("admin")
    order = (await db.execute(select(m.PaymentOrder).where(
        m.PaymentOrder.provider_order_id == body.razorpay_order_id,
        m.PaymentOrder.org_id == p.org.id))).scalar_one_or_none()
    if not order:
        raise HTTPException(404, "Order not found")
    if order.status == "paid":
        inv = (await db.execute(select(m.Invoice).where(
            m.Invoice.payment_ref == body.razorpay_payment_id))).scalar_one_or_none()
        return {"ok": True, "already_paid": True, "invoice": invoice_json(inv) if inv else None}
    if settings.razorpay_key_secret:
        expected = hmac.new(settings.razorpay_key_secret.encode(),
                            f"{body.razorpay_order_id}|{body.razorpay_payment_id}".encode(),
                            hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, body.razorpay_signature):
            raise HTTPException(400, "Invalid Razorpay signature")
    elif settings.is_production:
        raise HTTPException(503, "Razorpay is not configured")
    order.status = "paid"
    org = await db.get(m.Org, p.org.id); org.plan = order.plan
    invoice = await services.create_invoice(db, org, order.plan, body.razorpay_payment_id)
    await services.audit(db, p.org.id, p.user.email, "billing.razorpay.paid",
                         {"plan": order.plan, "payment_id": body.razorpay_payment_id})
    await db.commit()
    return {"ok": True, "plan": order.plan, "invoice": invoice_json(invoice)}


@app.post("/api/v1/billing/razorpay/webhook")
async def razorpay_webhook(request: Request, db: AsyncSession = Depends(get_db)):
    if not settings.razorpay_webhook_secret:
        raise HTTPException(503, "Razorpay webhook secret not configured (fail-closed)")
    body = await request.body()
    if not verify_hmac_sha256(settings.razorpay_webhook_secret, body,
                              request.headers.get("x-razorpay-signature", "")):
        raise HTTPException(400, "Invalid webhook signature")
    payload = json.loads(body or b"{}")
    event_id = request.headers.get("x-razorpay-event-id") or payload.get("event", "") + ":" + \
        str(payload.get("payload", {}).get("payment", {}).get("entity", {}).get("id", ""))
    existing = (await db.execute(select(m.WebhookEvent).where(
        m.WebhookEvent.source == "razorpay", m.WebhookEvent.event_id == event_id))).scalar_one_or_none()
    if existing:
        return {"ok": True, "duplicate": True}
    db.add(m.WebhookEvent(source="razorpay", event_id=event_id, payload=payload))
    entity = payload.get("payload", {}).get("payment", {}).get("entity", {})
    if payload.get("event") == "payment.captured" and entity.get("order_id"):
        order = (await db.execute(select(m.PaymentOrder).where(
            m.PaymentOrder.provider_order_id == entity["order_id"]))).scalar_one_or_none()
        if order and order.status != "paid":
            order.status = "paid"
            org = await db.get(m.Org, order.org_id); org.plan = order.plan
            await services.create_invoice(db, org, order.plan, entity.get("id", ""))
    await db.commit()
    return {"ok": True, "duplicate": False}


@app.post("/api/v1/billing/stripe/checkout")
async def stripe_checkout(body: PlanIn, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("admin")
    if not settings.stripe_secret_key:
        raise HTTPException(503, "Stripe is not configured (STRIPE_SECRET_KEY missing); use Razorpay")
    plan = _plan_or_422(body.plan)
    amount = plan["price_paise"] + round(plan["price_paise"] * 0.18)
    import stripe
    stripe.api_key = settings.stripe_secret_key
    session = stripe.checkout.Session.create(
        mode="payment", success_url=os.getenv("APP_URL", "http://localhost:3000") + "/billing?paid=1",
        cancel_url=os.getenv("APP_URL", "http://localhost:3000") + "/billing?cancelled=1",
        line_items=[{"price_data": {"currency": "inr", "unit_amount": amount,
                                    "product_data": {"name": f"CiteVault {plan['name']} (incl. GST)"}},
                     "quantity": 1}],
        metadata={"org_id": p.org.id, "plan": body.plan})
    db.add(m.PaymentOrder(org_id=p.org.id, provider="stripe", plan=body.plan,
                          amount_paise=amount, provider_order_id=session.id))
    await db.commit()
    return {"checkout_url": session.url, "session_id": session.id}


@app.post("/api/v1/billing/stripe/webhook")
async def stripe_webhook(request: Request, db: AsyncSession = Depends(get_db)):
    if not settings.stripe_secret_key or not settings.stripe_webhook_secret:
        raise HTTPException(503, "Stripe webhook not configured (fail-closed)")
    import stripe
    body = await request.body()
    try:
        event = stripe.Webhook.construct_event(body, request.headers.get("stripe-signature", ""),
                                               settings.stripe_webhook_secret)
    except Exception:
        raise HTTPException(400, "Invalid Stripe signature")
    existing = (await db.execute(select(m.WebhookEvent).where(
        m.WebhookEvent.source == "stripe", m.WebhookEvent.event_id == event["id"]))).scalar_one_or_none()
    if existing:
        return {"ok": True, "duplicate": True}
    db.add(m.WebhookEvent(source="stripe", event_id=event["id"], payload=json.loads(body)))
    if event["type"] == "checkout.session.completed":
        session = event["data"]["object"]
        order = (await db.execute(select(m.PaymentOrder).where(
            m.PaymentOrder.provider_order_id == session["id"]))).scalar_one_or_none()
        if order and order.status != "paid":
            order.status = "paid"
            org = await db.get(m.Org, order.org_id); org.plan = order.plan
            await services.create_invoice(db, org, order.plan, session.get("payment_intent", session["id"]))
    await db.commit()
    return {"ok": True, "duplicate": False}


# ---------------- admin: members, api keys, audit, exports, overview ----------------
@app.get("/api/v1/members")
async def list_members(p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("admin")
    rows = (await db.execute(select(m.Membership, m.User).join(m.User, m.User.id == m.Membership.user_id)
                             .where(m.Membership.org_id == p.org.id))).all()
    return [{"id": mem.id, "user_id": u.id, "email": u.email, "name": u.name, "role": mem.role,
             "totp_enabled": u.totp_enabled} for mem, u in rows]


class MemberPatchIn(BaseModel):
    role: str


@app.patch("/api/v1/members/{member_id}")
async def patch_member(member_id: str, body: MemberPatchIn, p: Principal = Depends(principal),
                       db: AsyncSession = Depends(get_db)):
    p.require("admin")
    if body.role not in ROLE_RANK:
        raise HTTPException(422, f"Role must be one of {sorted(ROLE_RANK)}")
    mem = await db.get(m.Membership, member_id)
    if not mem or mem.org_id != p.org.id:
        # also accept user_id
        mem = (await db.execute(select(m.Membership).where(
            m.Membership.org_id == p.org.id, m.Membership.user_id == member_id))).scalar_one_or_none()
    if not mem:
        raise HTTPException(404, "Member not found")
    if mem.role == "owner" and body.role != "owner" and p.role != "owner":
        raise HTTPException(403, "Only an owner can demote an owner")
    mem.role = body.role
    await services.invalidate_cache(db, p.org.id)
    await services.audit(db, p.org.id, p.user.email, "member.role.update",
                         {"member_id": mem.id, "role": body.role})
    await db.commit()
    return {"id": mem.id, "user_id": mem.user_id, "role": mem.role}


class ApiKeyIn(BaseModel):
    name: str; role: str = "analyst"


@app.get("/api/v1/api-keys")
async def list_api_keys(p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("admin")
    rows = (await db.execute(select(m.ApiKey).where(m.ApiKey.org_id == p.org.id,
                                                    m.ApiKey.revoked.is_(False)))).scalars().all()
    return [{"id": k.id, "name": k.name, "prefix": k.prefix, "role": k.role,
             "last_used_at": k.last_used_at.isoformat() if k.last_used_at else None,
             "created_at": k.created_at.isoformat() if k.created_at else None} for k in rows]


@app.post("/api/v1/api-keys", status_code=201)
async def create_api_key(body: ApiKeyIn, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("admin")
    if body.role not in ROLE_RANK or body.role == "owner":
        raise HTTPException(422, "API key role must be admin/editor/analyst/viewer")
    raw = "cv_live_" + secrets.token_urlsafe(32)
    key = m.ApiKey(org_id=p.org.id, name=body.name, prefix=raw[:16], key_hash=sha256_hex(raw), role=body.role)
    db.add(key)
    await services.audit(db, p.org.id, p.user.email, "api_key.create", {"name": body.name, "role": body.role})
    await db.commit(); await db.refresh(key)
    return {"id": key.id, "name": key.name, "prefix": key.prefix, "role": key.role,
            "key": raw, "shown_once": True}


@app.delete("/api/v1/api-keys/{key_id}")
async def delete_api_key(key_id: str, p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("admin")
    key = await db.get(m.ApiKey, key_id)
    if not key or key.org_id != p.org.id:
        raise HTTPException(404, "API key not found")
    key.revoked = True; await db.commit()
    return {"ok": True}


@app.get("/api/v1/audit")
async def list_audit(p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("admin")
    rows = (await db.execute(select(m.AuditLog).where(m.AuditLog.org_id == p.org.id)
                             .order_by(m.AuditLog.created_at.desc()).limit(200))).scalars().all()
    return [{"id": a.id, "actor": a.actor, "action": a.action, "detail": a.detail,
             "prev_hash": a.prev_hash, "entry_hash": a.entry_hash,
             "created_at": a.created_at.isoformat() if a.created_at else None} for a in rows]


@app.get("/api/v1/audit/verify")
async def verify_audit(p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("admin")
    rows = (await db.execute(select(m.AuditLog).where(m.AuditLog.org_id == p.org.id)
                             .order_by(m.AuditLog.created_at.asc(), m.AuditLog.id.asc()))).scalars().all()
    prev, broken = "0" * 64, []
    for a in rows:
        payload = json.dumps({"org": a.org_id, "actor": a.actor, "action": a.action,
                              "detail": a.detail, "prev": a.prev_hash}, sort_keys=True, default=str)
        if a.prev_hash != prev or hashlib.sha256(payload.encode()).hexdigest() != a.entry_hash:
            broken.append(a.id)
        prev = a.entry_hash
    return {"ok": not broken, "entries": len(rows), "broken_entry_ids": broken}


@app.post("/api/v1/exports/bundle")
async def export_bundle(p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    p.require("admin")
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
    from cryptography.hazmat.primitives import serialization
    if settings.bundle_signing_key:
        seed = base64.b64decode(settings.bundle_signing_key)
        private = Ed25519PrivateKey.from_private_bytes(seed)
        key_source = "env"
    else:
        private = Ed25519PrivateKey.generate()
        key_source = "ephemeral"  # set BUNDLE_SIGNING_PRIVATE_KEY for a stable identity
    collections = (await db.execute(select(m.Collection).where(m.Collection.org_id == p.org.id))).scalars().all()
    documents = (await db.execute(select(m.Document).where(
        m.Document.org_id == p.org.id, m.Document.deleted_at.is_(None)))).scalars().all()
    manifest = {"org": org_json(p.org), "exported_at": datetime.now(timezone.utc).isoformat(),
                "collections": [collection_json(c) for c in collections],
                "documents": [document_json(d) for d in documents],
                "counts": {"collections": len(collections), "documents": len(documents),
                           "chunks": sum(d.chunk_count for d in documents)}}
    canonical = json.dumps(manifest, sort_keys=True, default=str).encode()
    signature = private.sign(canonical)
    public = private.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    await services.audit(db, p.org.id, p.user.email, "export.bundle", {"documents": len(documents)})
    await db.commit()
    return {"manifest": manifest, "algorithm": "Ed25519", "key_source": key_source,
            "signature_b64": base64.b64encode(signature).decode(),
            "public_key_b64": base64.b64encode(public).decode(),
            "manifest_sha256": hashlib.sha256(canonical).hexdigest()}


@app.get("/api/v1/overview")
async def overview(p: Principal = Depends(principal), db: AsyncSession = Depends(get_db)):
    month_start = datetime.now(timezone.utc).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    async def count(model, *conds):
        return (await db.execute(select(func.count(model.id)).where(*conds))).scalar() or 0
    traces = (await db.execute(select(m.Trace).where(m.Trace.org_id == p.org.id,
                                                     m.Trace.created_at >= month_start))).scalars().all()
    return {
        "collections": await count(m.Collection, m.Collection.org_id == p.org.id),
        "documents": await count(m.Document, m.Document.org_id == p.org.id, m.Document.deleted_at.is_(None)),
        "chunks": (await db.execute(select(func.count(m.Chunk.id)).where(m.Chunk.org_id == p.org.id))).scalar() or 0,
        "members": await count(m.Membership, m.Membership.org_id == p.org.id),
        "queries_this_month": len(traces),
        "abstention_rate": round(sum(1 for t in traces if t.abstained) / len(traces), 4) if traces else 0.0,
        "avg_latency_ms": round(sum(t.latency_ms for t in traces) / len(traces), 2) if traces else 0.0,
        "avg_confidence": round(sum(t.confidence for t in traces) / len(traces), 4) if traces else 0.0,
        "cost_this_month_inr": round(sum(t.cost_inr for t in traces), 2),
        "monthly_budget_inr": p.org.monthly_budget_inr,
        "plan": p.org.plan, "role": p.role,
    }


# ---------------- inbound webhooks: Confluence / Notion / Slack ----------------
@app.post("/api/v1/webhooks/{source}")
async def inbound_webhook(source: str, request: Request, db: AsyncSession = Depends(get_db)):
    if source not in ("confluence", "notion", "slack"):
        raise HTTPException(404, "Unknown webhook source")
    secret = os.getenv(f"WEBHOOK_SECRET_{source.upper()}", "") or os.getenv("WEBHOOK_SECRET", "")
    if not secret:
        raise HTTPException(503, f"{source} webhook secret not configured (fail-closed)")
    body = await request.body()
    if source == "slack":
        ts = request.headers.get("x-slack-request-timestamp", "")
        expected = "v0=" + hmac.new(secret.encode(), f"v0:{ts}:".encode() + body, hashlib.sha256).hexdigest()
        if not ts or abs(time.time() - int(ts)) > 300 or not hmac.compare_digest(
                expected, request.headers.get("x-slack-signature", "")):
            raise HTTPException(400, "Invalid Slack signature")
    else:
        signature = request.headers.get("x-citevault-signature") or request.headers.get("x-hub-signature-256", "")
        if not verify_hmac_sha256(secret, body, signature):
            raise HTTPException(400, "Invalid webhook signature")
    payload = json.loads(body or b"{}")
    if source == "slack" and payload.get("type") == "url_verification":
        return {"challenge": payload.get("challenge", "")}
    event_id = str(payload.get("event_id") or payload.get("id") or hashlib.sha256(body).hexdigest())
    existing = (await db.execute(select(m.WebhookEvent).where(
        m.WebhookEvent.source == source, m.WebhookEvent.event_id == event_id))).scalar_one_or_none()
    if existing:
        return {"ok": True, "duplicate": True}
    org_id = payload.get("org_id") or request.headers.get("x-org-id", "")
    org = await db.get(m.Org, org_id) if org_id else None
    if not org:
        raise HTTPException(422, "Payload must include a valid org_id (or X-Org-Id header)")
    db.add(m.WebhookEvent(source=source, event_id=event_id, org_id=org.id, payload=payload))
    await db.commit()
    # ingest text content when the adapter payload carries it
    text = payload.get("text") or payload.get("body") or payload.get("content") or ""
    if source == "slack":
        text = text or payload.get("event", {}).get("text", "")
    document_id = None
    if text:
        collection_id = payload.get("collection_id")
        coll = await db.get(m.Collection, collection_id) if collection_id else None
        if not coll or coll.org_id != org.id:
            coll = (await db.execute(select(m.Collection).where(
                m.Collection.org_id == org.id, m.Collection.name == "Imports"))).scalar_one_or_none()
            if not coll:
                coll = m.Collection(org_id=org.id, name="Imports", description="Webhook imports")
                db.add(coll); await db.commit(); await db.refresh(coll)
        title = payload.get("title") or f"{source} import {event_id[:12]}"
        doc, _ = await services.ingest_document(
            db, org_id=org.id, collection_id=coll.id, title=title,
            data=f"# {title}\n\n{text}".encode(), filename="import.md",
            source_type="webhook", created_by=f"webhook:{source}")
        document_id = doc.id
    job = m.Job(org_id=org.id, kind=f"webhook:{source}", status="completed",
                detail={"event_id": event_id, "document_id": document_id},
                finished_at=datetime.now(timezone.utc))
    db.add(job); await db.commit()
    return {"ok": True, "duplicate": False, "document_id": document_id}


# ---------------- health ----------------
@app.get("/healthz")
async def healthz():
    return {"status": "ok", "service": "citevault-api"}


@app.get("/readyz")
async def readyz(db: AsyncSession = Depends(get_db)):
    try:
        await db.execute(select(func.count(m.Org.id)))
        db_ok = True
    except Exception:
        db_ok = False
    redis_mode = "memory" if settings.redis_url.startswith("memory") else "redis"
    if redis_mode == "redis":
        try:
            import redis.asyncio as aioredis
            client = aioredis.from_url(settings.redis_url, socket_timeout=2)
            await client.ping(); await client.aclose()
        except Exception:
            redis_mode = "redis-unavailable-memory-fallback"
    body = {"status": "ready" if db_ok else "not_ready", "db": "ok" if db_ok else "error",
            "cache": redis_mode, "embedding_provider": settings.embedding_provider,
            "llm_provider": settings.llm_provider}
    return JSONResponse(body, status_code=200 if db_ok else 503)


@app.get("/")
async def root():
    return {"service": "CiteVault AI API", "docs": "/docs", "health": "/healthz"}
