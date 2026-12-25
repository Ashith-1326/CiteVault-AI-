import hashlib, json, math, re, time
from datetime import datetime, timezone
from sqlalchemy import select, func, delete, exists, or_, and_
from sqlalchemy.ext.asyncio import AsyncSession

from . import models as m
from . import rag
from .config import get_settings
from .security import sha256_hex

PLANS = [
    {"id": "starter", "name": "Starter", "price_paise": 499900, "price_inr": 4999, "currency": "INR",
     "gst_rate": 18, "limits": {"collections": 10, "documents": 500, "queries_per_month": 2000, "members": 10},
     "features": ["Hybrid search with citations", "ACL collections", "Eval datasets", "Email support"]},
    {"id": "growth", "name": "Growth", "price_paise": 1999900, "price_inr": 19999, "currency": "INR",
     "gst_rate": 18, "limits": {"collections": 50, "documents": 5000, "queries_per_month": 20000, "members": 50},
     "features": ["Everything in Starter", "TOTP MFA + API keys", "Trace explorer", "Webhook ingestion", "Priority support"]},
    {"id": "enterprise", "name": "Enterprise", "price_paise": 7999900, "price_inr": 79999, "currency": "INR",
     "gst_rate": 18, "limits": {"collections": 500, "documents": 50000, "queries_per_month": 200000, "members": 500},
     "features": ["Everything in Growth", "Ed25519 export bundles", "Custom budget caps", "Dedicated support"]},
]
PLAN_BY_ID = {p["id"]: p for p in PLANS}


class BudgetExceeded(Exception):
    pass


async def audit(db: AsyncSession, org_id: str, actor: str, action: str, detail: dict):
    last = (await db.execute(select(m.AuditLog).where(m.AuditLog.org_id == org_id)
                             .order_by(m.AuditLog.created_at.desc(), m.AuditLog.id.desc()).limit(1))).scalar_one_or_none()
    prev = last.entry_hash if last else "0" * 64
    payload = json.dumps({"org": org_id, "actor": actor, "action": action, "detail": detail, "prev": prev},
                         sort_keys=True, default=str)
    entry = m.AuditLog(org_id=org_id, actor=actor, action=action, detail=detail,
                       prev_hash=prev, entry_hash=hashlib.sha256(payload.encode()).hexdigest())
    db.add(entry)
    return entry


async def user_group_ids(db: AsyncSession, user_id: str) -> list[str]:
    rows = (await db.execute(select(m.GroupMember.group_id).where(m.GroupMember.user_id == user_id))).scalars().all()
    return list(rows)


def _acl_condition(acl_model, outer_col, fk_name: str, user_id: str, group_ids: list[str], role: str):
    """SQL condition: no ACL rows (org-wide) OR a row matches user/group/role.
    Embedded in the candidate query itself = pre-filter, never post-filter."""
    principals = [and_(acl_model.principal_type == "user", acl_model.principal_id == user_id),
                  and_(acl_model.principal_type == "role", acl_model.principal_id == role)]
    if group_ids:
        principals.append(and_(acl_model.principal_type == "group", acl_model.principal_id.in_(group_ids)))
    fk = acl_model.__table__.c[fk_name]
    has_acl = exists(select(acl_model.id).where(outer_col == fk))
    matches = exists(select(acl_model.id).where(outer_col == fk, or_(*principals)))
    return or_(~has_acl, matches)


async def accessible_collection_ids(db, org_id, user_id, role, group_ids) -> list[str]:
    q = select(m.Collection.id).where(m.Collection.org_id == org_id)
    if role not in ("owner", "admin"):
        q = q.where(_acl_condition(m.CollectionACL, m.Collection.id, "collection_id", user_id, group_ids, role))
    return list((await db.execute(q)).scalars().all())


async def collection_accessible(db, collection, user_id, role, group_ids) -> bool:
    if role in ("owner", "admin"):
        return True
    ids = await accessible_collection_ids(db, collection.org_id, user_id, role, group_ids)
    return collection.id in ids


async def invalidate_cache(db, org_id: str):
    await db.execute(delete(m.SemanticCache).where(m.SemanticCache.org_id == org_id))


async def _index_chunks(db, doc: m.Document, elements: list[dict]) -> int:
    chunks = rag.chunk_elements(elements, doc.title)
    embeddings, _provider = await rag.embed_texts([c["contextual_text"] for c in chunks]) if chunks else ([], "local")
    for i, (c, emb) in enumerate(zip(chunks, embeddings)):
        db.add(m.Chunk(org_id=doc.org_id, collection_id=doc.collection_id, document_id=doc.id,
                       ordinal=i, text=c["text"], contextual_text=c["contextual_text"],
                       parent_text=c["parent_text"], heading_path=c["heading_path"],
                       section=c["section"], page=c["page"], embedding=emb, token_count=c["token_count"]))
    doc.chunk_count = len(chunks)
    return len(chunks)


async def ingest_document(db, *, org_id, collection_id, title, data: bytes, filename: str,
                          source_type="upload", source_url="", redact=False, created_by="",
                          acl_user_ids: list[str] | None = None) -> tuple[m.Document, bool]:
    """Returns (document, deduped). Parses, sanitises, optionally PII-redacts,
    chunks hierarchically and embeds. Synchronous but recorded as a Job."""
    sha = hashlib.sha256(data).hexdigest()
    existing = (await db.execute(select(m.Document).where(
        m.Document.org_id == org_id, m.Document.collection_id == collection_id,
        m.Document.sha256 == sha, m.Document.deleted_at.is_(None)))).scalar_one_or_none()
    if existing:
        return existing, True
    job = m.Job(org_id=org_id, kind="ingest", status="running", detail={"title": title, "filename": filename})
    db.add(job); await db.flush()
    try:
        elements = rag.parse_document(data, filename)
        pii_count = injection_flags = 0
        for e in elements:
            e["text"], n = rag.sanitize_injection(e["text"]); injection_flags += n
            if redact:
                e["text"], n = rag.redact_pii(e["text"]); pii_count += n
        needs_ocr = filename.lower().endswith(".pdf") and not any(e["text"].strip() for e in elements)
        max_version = (await db.execute(select(func.max(m.Document.version)).where(
            m.Document.org_id == org_id, m.Document.collection_id == collection_id,
            m.Document.title == title))).scalar() or 0
        doc = m.Document(org_id=org_id, collection_id=collection_id, title=title, source_type=source_type,
                         source_url=source_url, mime=filename.rsplit(".", 1)[-1].lower() if "." in filename else "",
                         sha256=sha, version=max_version + 1,
                         status="needs_ocr" if needs_ocr else "indexed", needs_ocr=needs_ocr,
                         redact_pii=redact, pii_redactions=pii_count, injection_flags=injection_flags,
                         elements=elements, created_by=created_by)
        db.add(doc); await db.flush()
        for uid_ in (acl_user_ids or []):
            db.add(m.DocumentACL(document_id=doc.id, principal_type="user", principal_id=uid_))
        count = 0 if needs_ocr else await _index_chunks(db, doc, elements)
        job.status = "completed"; job.finished_at = datetime.now(timezone.utc)
        job.detail = {**job.detail, "document_id": doc.id, "chunks": count, "needs_ocr": needs_ocr,
                      "pii_redactions": pii_count, "injection_flags": injection_flags}
        await invalidate_cache(db, org_id)
        await db.commit(); await db.refresh(doc)
        return doc, False
    except Exception as exc:
        job.status = "failed"; job.error = str(exc)[:500]; job.finished_at = datetime.now(timezone.utc)
        await db.commit()
        raise


async def reindex_document(db, doc: m.Document) -> int:
    await db.execute(delete(m.Chunk).where(m.Chunk.document_id == doc.id))
    count = await _index_chunks(db, doc, doc.elements or [])
    doc.status = "needs_ocr" if doc.needs_ocr else "indexed"
    await invalidate_cache(db, doc.org_id)
    job = m.Job(org_id=doc.org_id, kind="reindex", status="completed",
                detail={"document_id": doc.id, "chunks": count}, finished_at=datetime.now(timezone.utc))
    db.add(job); await db.commit()
    return count


async def retrieve(db, *, org_id, user_id, role, group_ids, question, collection_ids=None, top_k=24):
    """ACL PRE-FILTER: tenant + collection ACL + document ACL are WHERE clauses
    of the candidate query; restricted chunks never enter scoring at all."""
    q = (select(m.Chunk, m.Document.title)
         .join(m.Document, m.Document.id == m.Chunk.document_id)
         .where(m.Chunk.org_id == org_id, m.Chunk.is_parent.is_(False),
                m.Document.deleted_at.is_(None), m.Document.status == "indexed"))
    if collection_ids:
        q = q.where(m.Chunk.collection_id.in_(collection_ids))
    if role not in ("owner", "admin"):
        q = q.where(_acl_condition(m.CollectionACL, m.Chunk.collection_id, "collection_id", user_id, group_ids, role))
        q = q.where(_acl_condition(m.DocumentACL, m.Chunk.document_id, "document_id", user_id, group_ids, role))
    rows = (await db.execute(q.limit(5000))).all()
    if not rows:
        return [], "local"
    rewrites = rag.expand_queries(question)
    q_embeddings, provider = await rag.embed_texts(rewrites)
    bm25 = rag.BM25([rag.content_tokens(r[0].contextual_text) for r in rows])
    dense_scores, bm25_scores = [], []
    for i, (chunk, _title) in enumerate(rows):
        dense_scores.append(max(rag.cosine(e, chunk.embedding) for e in q_embeddings))
        bm25_scores.append(max(bm25.score(rag.content_tokens(rw), i) for rw in rewrites))
    dense_rank = sorted(range(len(rows)), key=lambda i: -dense_scores[i])[:top_k]
    bm25_rank = sorted(range(len(rows)), key=lambda i: -bm25_scores[i])[:top_k]
    fused = rag.rrf_fuse([dense_rank, bm25_rank])
    max_bm25 = max(bm25_scores) or 1.0
    candidates = []
    for i, rrf in fused.items():
        chunk, title = rows[i]
        candidates.append({
            "chunk_id": chunk.id, "document_id": chunk.document_id, "document_title": title,
            "collection_id": chunk.collection_id, "text": chunk.text, "parent_text": chunk.parent_text,
            "section": chunk.section, "page": chunk.page, "heading_path": chunk.heading_path,
            "embedding": chunk.embedding, "token_count": chunk.token_count,
            "dense": round(dense_scores[i], 4), "bm25": round(bm25_scores[i] / max_bm25, 4),
            "rrf": round(rrf, 6), "rerank": round(rag.rerank_score(question, chunk.text, chunk.heading_path), 4),
        })
    candidates.sort(key=lambda c: -(c["rrf"] * 10 + c["rerank"]))
    return candidates[:top_k], provider


async def run_query(db, *, org: m.Org, user_id, role, question, collection_ids=None,
                    use_cache=True, record_trace=True) -> dict:
    started = time.perf_counter()
    stages, breakdown = [], {}

    def stage(name, t0, detail=""):
        ms = round((time.perf_counter() - t0) * 1000, 2)
        stages.append({"name": name, "ms": ms, "detail": detail}); breakdown[name] = ms
        return time.perf_counter()

    # budget cap (month-to-date trace cost)
    month_start = datetime.now(timezone.utc).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    spent = (await db.execute(select(func.coalesce(func.sum(m.Trace.cost_inr), 0.0)).where(
        m.Trace.org_id == org.id, m.Trace.created_at >= month_start))).scalar() or 0.0
    if spent >= org.monthly_budget_inr:
        raise BudgetExceeded(f"Monthly budget cap ₹{org.monthly_budget_inr:,.0f} reached (spent ₹{spent:,.2f})")

    t = time.perf_counter()
    group_ids = await user_group_ids(db, user_id)
    accessible = await accessible_collection_ids(db, org.id, user_id, role, group_ids)
    effective_collections = [c for c in (collection_ids or accessible) if c in accessible] \
        if role not in ("owner", "admin") else (collection_ids or accessible)
    acl_hash = sha256_hex(json.dumps({"u": user_id, "r": role, "g": sorted(group_ids),
                                      "c": sorted(effective_collections)}, sort_keys=True))
    intent = rag.classify_intent(question)
    rewrites = rag.expand_queries(question)
    t = stage("understand", t, f"intent={intent}")

    question_norm = " ".join(rag.content_tokens(question))
    cache_key = sha256_hex(f"{org.id}|{acl_hash}|{question_norm}|{sorted(effective_collections)}")
    if use_cache:
        hit = (await db.execute(select(m.SemanticCache).where(
            m.SemanticCache.org_id == org.id, m.SemanticCache.cache_key == cache_key))).scalar_one_or_none()
        if hit is None:  # semantic near-duplicate, same ACL scope only
            q_emb, _ = await rag.embed_texts([question])
            rows = (await db.execute(select(m.SemanticCache).where(
                m.SemanticCache.org_id == org.id, m.SemanticCache.acl_hash == acl_hash).limit(200))).scalars().all()
            hit = next((r for r in rows if rag.cosine(q_emb[0], r.embedding) > 0.97), None)
        if hit:
            result = dict(hit.result); result["cached"] = True; result["cost_inr"] = 0.0
            result["latency_ms"] = round((time.perf_counter() - started) * 1000, 2)
            result["stages"] = stages + [{"name": "cache", "ms": result["latency_ms"], "detail": "semantic cache hit"}]
            if record_trace:
                trace = m.Trace(org_id=org.id, user_id=user_id, question=question, answer=result["answer"],
                                abstained=result["abstained"], confidence=result["confidence"], intent=intent,
                                rewrites=rewrites, citations=result["citations"], stages=result["stages"],
                                latency_ms=result["latency_ms"], cached=True)
                db.add(trace); await db.commit(); result["trace_id"] = trace.id
            return result
    t = stage("cache_check", t, "miss")

    candidates, provider = await retrieve(db, org_id=org.id, user_id=user_id, role=role,
                                          group_ids=group_ids, question=question,
                                          collection_ids=effective_collections)
    t = stage("retrieve", t, f"{len(candidates)} candidates via {provider} embedder, ACL pre-filtered")
    selected = rag.mmr_select(candidates)
    confidence, missing = rag.grade_retrieval(question, selected)
    t = stage("grade", t, f"CRAG confidence={confidence}")
    if confidence < 0.35 and candidates:
        # CRAG corrective rewrite, once
        rewritten = " ".join(rag.content_tokens(question)) + " " + " ".join(
            s for tok in rag.content_tokens(question) for s in rag.SYNONYMS.get(tok, []))
        rewrites = rewrites + [f"crag_rewrite: {rewritten}"]
        candidates2, _ = await retrieve(db, org_id=org.id, user_id=user_id, role=role,
                                        group_ids=group_ids, question=rewritten or question,
                                        collection_ids=effective_collections)
        selected2 = rag.mmr_select(candidates2)
        conf2, missing2 = rag.grade_retrieval(question, selected2)
        if conf2 > confidence:
            candidates, selected, confidence, missing = candidates2, selected2, conf2, missing2
        t = stage("crag_rewrite", t, f"confidence after rewrite={confidence}")

    best_rerank = max((c["rerank"] for c in selected), default=0.0)
    abstained = not selected or confidence < 0.30 or best_rerank < 0.18
    citations, answer = [], ""
    if abstained:
        answer = ("I don't have enough grounded evidence in the collections you can access to answer that. "
                  + (f"Missing coverage for: {', '.join(missing[:6])}." if missing else ""))
    else:
        llm = await rag.llm_answer(question, selected)
        if llm and not llm.get("rejected"):
            answer, citations = llm["answer"], llm["citations"]
            t = stage("generate", t, "LLM JSON answer, citation IDs verified")
        else:
            if llm and llm.get("rejected"):
                stages.append({"name": "citation_verify", "ms": 0,
                               "detail": f"rejected hallucinated citations {llm['hallucinated']}; extractive fallback"})
            answer, citations = rag.extractive_answer(question, selected)
            t = stage("generate", t, "extractive grounded answer")
    tokens_in = len(rag.tokens(question)) + sum(c["token_count"] for c in selected)
    tokens_out = len(rag.tokens(answer))
    cost = 0.0 if abstained and not selected else round(0.02 + tokens_in * 0.000004 + tokens_out * 0.000012, 4)
    latency = round((time.perf_counter() - started) * 1000, 2)
    result = {"answer": answer, "citations": citations, "abstained": abstained,
              "missing": missing if abstained else [], "confidence": confidence,
              "trace_id": "", "latency_ms": latency, "cost_inr": cost, "cached": False,
              "stages": stages, "intent": intent, "rewrites": rewrites}
    chunk_scores = [{k: c[k] for k in ("chunk_id", "document_id", "document_title", "dense", "bm25", "rrf", "rerank", "section", "page")}
                    for c in candidates[:12]]
    if record_trace:
        trace = m.Trace(org_id=org.id, user_id=user_id, question=question, answer=answer, abstained=abstained,
                        confidence=confidence, intent=intent, rewrites=rewrites, chunks=chunk_scores,
                        citations=citations, stages=stages, latency_ms=latency, latency_breakdown=breakdown,
                        tokens_in=tokens_in, tokens_out=tokens_out, cost_inr=cost, cached=False)
        db.add(trace); await db.flush(); result["trace_id"] = trace.id
    if use_cache and not abstained:
        q_emb, _ = await rag.embed_texts([question])
        db.add(m.SemanticCache(org_id=org.id, cache_key=cache_key, acl_hash=acl_hash,
                               question_norm=question_norm, embedding=q_emb[0],
                               result={k: result[k] for k in ("answer", "citations", "abstained", "missing",
                                                               "confidence", "trace_id", "latency_ms", "cost_inr")}))
    await db.commit()
    result["_selected"] = selected
    result["_candidates"] = candidates
    return result


def public_query_result(result: dict) -> dict:
    return {k: result[k] for k in ("answer", "citations", "abstained", "missing", "confidence",
                                   "trace_id", "latency_ms", "cost_inr", "cached", "stages")}


async def run_evals(db, *, org, user_id, role, dataset: m.EvalDataset) -> m.EvalRun:
    items = (await db.execute(select(m.EvalItem).where(m.EvalItem.dataset_id == dataset.id))).scalars().all()
    per_item, latencies, costs = [], [], []
    agg = {"faithfulness": [], "relevancy": [], "context_precision": [],
                     "context_recall": [], "citation_accuracy": []}
    for item in items:
        result = await run_query(db, org=org, user_id=user_id, role=role, question=item.question,
                                 use_cache=False, record_trace=True)
        selected = result.pop("_selected", []); result.pop("_candidates", None)
        latencies.append(result["latency_ms"]); costs.append(result["cost_inr"])
        keywords = [k.lower() for k in (item.expected_keywords or [])]
        context_text = " ".join(c["text"].lower() for c in selected)
        if item.should_abstain:
            faith = relev = prec = recall = cite_acc = 1.0 if result["abstained"] else 0.0
        else:
            # faithfulness: cited quotes actually present in their chunks
            by_id = {c["chunk_id"]: c["text"] for c in selected}
            supported = sum(1 for cit in result["citations"]
                            if cit["quote"][:80].lower() in by_id.get(cit["chunk_id"], "").lower()
                            or set(rag.content_tokens(cit["quote"])) <= set(rag.content_tokens(by_id.get(cit["chunk_id"], ""))))
            faith = supported / len(result["citations"]) if result["citations"] else 0.0
            expected = item.expected_answer or " ".join(keywords)
            relev = max(0.0, rag.cosine(rag.local_embed(result["answer"]), rag.local_embed(expected))) if expected else 0.0
            relevant = sum(1 for c in selected if any(k in c["text"].lower() for k in keywords)
                           or (item.expected_document_title and c["document_title"] == item.expected_document_title))
            prec = relevant / len(selected) if selected else 0.0
            recall = (sum(1 for k in keywords if k in context_text) / len(keywords)) if keywords else (1.0 if selected else 0.0)
            cite_hits = sum(1 for cit in result["citations"] if any(k in cit["quote"].lower() for k in keywords)
                            or (item.expected_document_title and cit["document_title"] == item.expected_document_title))
            cite_acc = cite_hits / len(result["citations"]) if result["citations"] else 0.0
        scores = {"faithfulness": round(faith, 4), "relevancy": round(relev, 4),
                  "context_precision": round(prec, 4), "context_recall": round(recall, 4),
                  "citation_accuracy": round(cite_acc, 4)}
        for k, v in scores.items():
            agg[k].append(v)
        per_item.append({"item_id": item.id, "question": item.question, "answer": result["answer"],
                         "abstained": result["abstained"], "trace_id": result["trace_id"],
                         "latency_ms": result["latency_ms"], "cost_inr": result["cost_inr"], **scores})
    lat_sorted = sorted(latencies)
    p95 = lat_sorted[min(len(lat_sorted) - 1, math.ceil(0.95 * len(lat_sorted)) - 1)] if lat_sorted else 0.0
    metrics = {k: round(sum(v) / len(v), 4) if v else 0.0 for k, v in agg.items()}
    metrics.update({"p95_latency_ms": round(p95, 2),
                    "cost_per_query_inr": round(sum(costs) / len(costs), 4) if costs else 0.0,
                    "items": len(items)})
    run = m.EvalRun(org_id=org.id, dataset_id=dataset.id, metrics=metrics, results=per_item)
    db.add(run); await db.commit(); await db.refresh(run)
    return run


async def create_invoice(db, org: m.Org, plan_id: str, payment_ref: str) -> m.Invoice:
    plan = PLAN_BY_ID[plan_id]
    subtotal = plan["price_paise"]
    gst = round(subtotal * 0.18)
    s = get_settings()
    intra_state = bool(org.state_code) and org.state_code == s.supplier_state_code
    count = (await db.execute(select(func.count(m.Invoice.id)))).scalar() or 0
    inv = m.Invoice(org_id=org.id, number=f"CV-{datetime.now(timezone.utc).year}-{count + 1:04d}",
                    plan=plan_id, subtotal_paise=subtotal, gst_paise=gst,
                    cgst_paise=gst // 2 if intra_state else 0,
                    sgst_paise=gst - gst // 2 if intra_state else 0,
                    igst_paise=0 if intra_state else gst,
                    total_paise=subtotal + gst, status="paid", gstin=org.gstin,
                    place_of_supply=org.state_code or s.supplier_state_code, payment_ref=payment_ref)
    db.add(inv); await db.flush()
    return inv
