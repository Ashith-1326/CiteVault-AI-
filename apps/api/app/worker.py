"""Optional async worker (docker-compose profile). Cloud free tier ingests
inline; this polls queued job records and executes reindex jobs."""
from __future__ import annotations
import asyncio, logging
from sqlalchemy import select
from . import models as m, services
from .db import SessionLocal, init_db
from .models import now
log = logging.getLogger("citevault.worker")

async def process_once() -> int:
    done = 0
    async with SessionLocal() as db:
        jobs = (await db.scalars(select(m.Job).where(m.Job.status == "queued").limit(10))).all()
        for job in jobs:
            job.status = "running"; await db.commit()
            try:
                doc_id = (job.detail or {}).get("document_id")
                if job.kind in ("reindex", "ingest") and doc_id:
                    doc = await db.get(m.Document, doc_id)
                    if doc is None or doc.org_id != job.org_id:
                        raise ValueError("document not found in tenant")
                    job.detail = {**(job.detail or {}), "chunks": await services.reindex_document(db, doc)}
                job.status = "completed"
            except Exception as exc:  # recorded, not swallowed
                job.status = "failed"; job.error = str(exc)[:500]
            job.finished_at = now(); await db.commit(); done += 1
    return done

async def main():
    logging.basicConfig(level=logging.INFO)
    await init_db()
    log.info("worker polling queued jobs")
    while True:
        if await process_once() == 0:
            await asyncio.sleep(5)

if __name__ == "__main__":
    asyncio.run(main())
