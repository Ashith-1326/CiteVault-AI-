"""Idempotent demo seed: sandbox org, 3 collections ingested through the real
pipeline, golden eval set, 2 GST invoices, traces from real queries."""
from sqlalchemy import select
from . import models as m
from . import services
from .db import SessionLocal
from .security import hash_password

DEMO_EMAIL = "demo@citevault.dev"
DEMO_PASSWORD = "citevault-demo"

DOCS = {
    "Company Policies": [
        ("Leave Policy 2026", """# Leave Policy 2026
## Annual Leave
Every full-time employee receives 24 days of annual leave per calendar year. Annual leave accrues at 2 days per month and unused annual leave can be carried forward up to 10 days into the next year.
## Sick Leave
Employees receive 12 days of sick leave per year. A medical certificate is required for sick leave longer than 3 consecutive days.
## Work From Home
Employees may work from home up to 3 days per week with manager approval. The core collaboration hours are 11:00 to 16:00 IST.
"""),
        ("Expense & Reimbursement Policy", """# Expense and Reimbursement Policy
## Travel
Domestic flight travel is reimbursed up to INR 12000 per round trip in economy class. Hotel stays are reimbursed up to INR 4500 per night in metro cities.
## Submission
Expense claims must be submitted within 30 days of the expense date with GST invoices attached. Approved reimbursements are paid in the next payroll cycle.
## Equipment
Employees receive a laptop refresh every 3 years and a one-time home office allowance of INR 25000.
"""),
    ],
    "Product Docs": [
        ("CiteVault Ingestion Guide", """# CiteVault Ingestion Guide
## Supported Formats
CiteVault ingests PDF, DOCX, PPTX, XLSX, Markdown, HTML and plain text documents. Scanned PDFs without a text layer are flagged as needs_ocr instead of being silently indexed.
## Chunking
Documents are split into hierarchical parent and child chunks at sentence boundaries. Each child chunk stores a contextual prepend with the document title, section and page.
## Deduplication
Uploads are deduplicated by SHA-256 hash within a collection. Uploading changed content under the same title creates a new version.
"""),
        ("CiteVault Query & Citations", """# CiteVault Query and Citations
## Hybrid Retrieval
Queries run dense vector search and BM25 keyword search in parallel, fused with reciprocal rank fusion, then reranked before answer generation.
## Citations
Every answer sentence carries a numbered citation that resolves to the exact chunk, document, page and section it came from. Citation IDs are verified against the retrieved set and hallucinated citations are rejected.
## Abstention
When retrieval confidence is low, CiteVault abstains and reports which terms were missing instead of fabricating an answer.
"""),
    ],
    "Support Runbooks": [
        ("Password Reset Runbook", """# Password Reset Runbook
## Self Service
Users reset their password from the sign-in page using the forgot password link. The reset link expires after 30 minutes.
## Admin Reset
Workspace admins can force a password reset from Members settings. Forced resets revoke all active refresh sessions immediately.
## Lockout
After 5 failed login attempts the account is locked with exponential backoff starting at 1 minute.
"""),
        ("Billing & GST Runbook", """# Billing and GST Runbook
## Plans
The Starter plan costs INR 4999 per month, Growth costs INR 19999 per month and Enterprise costs INR 79999 per month, excluding GST.
## GST Invoices
GST is charged at 18 percent. Intra-state supplies split GST into CGST and SGST; inter-state supplies charge IGST. Invoices show the customer GSTIN and place of supply.
## Payments
Razorpay is the primary payment provider for UPI, cards and netbanking in India. Stripe is available as a secondary provider for international cards.
"""),
    ],
}

GOLDEN = [
    ("How many days of annual leave do employees receive?", "Employees receive 24 days of annual leave per calendar year.", ["24 days", "annual leave"], "Leave Policy 2026", False),
    ("What is the hotel reimbursement limit per night?", "Hotel stays are reimbursed up to INR 4500 per night in metro cities.", ["4500", "hotel"], "Expense & Reimbursement Policy", False),
    ("Which document formats does CiteVault ingest?", "CiteVault ingests PDF, DOCX, PPTX, XLSX, Markdown, HTML and plain text.", ["pdf", "docx"], "CiteVault Ingestion Guide", False),
    ("How are citations verified?", "Citation IDs are verified against the retrieved set and hallucinated citations are rejected.", ["citation", "verified"], "CiteVault Query & Citations", False),
    ("How much does the Growth plan cost?", "Growth costs INR 19999 per month excluding GST.", ["19999", "growth"], "Billing & GST Runbook", False),
    ("What is the capital of Mars colony Alpha?", "", [], "", True),
]


async def seed_demo():
    async with SessionLocal() as db:
        existing = (await db.execute(select(m.User).where(m.User.email == DEMO_EMAIL))).scalar_one_or_none()
        if existing:
            return {"seeded": False, "reason": "demo user exists"}
        org = m.Org(name="CiteVault Sandbox", slug="citevault-sandbox", plan="growth",
                    monthly_budget_inr=20000, billing_name="CiteVault Sandbox Pvt Ltd",
                    billing_email="billing@citevault.dev", gstin="29AAKCS1234F1Z5", state_code="29",
                    billing_address="Bengaluru, Karnataka")
        user = m.User(email=DEMO_EMAIL, name="Demo Admin", password_hash=hash_password(DEMO_PASSWORD))
        db.add_all([org, user]); await db.flush()
        db.add(m.Membership(org_id=org.id, user_id=user.id, role="owner"))
        group = m.Group(org_id=org.id, name="All Staff"); db.add(group); await db.flush()
        db.add(m.GroupMember(group_id=group.id, user_id=user.id))
        await db.commit()
        for coll_name, docs in DOCS.items():
            coll = m.Collection(org_id=org.id, name=coll_name, description=f"{coll_name} (seeded sample)",
                                created_by=user.id)
            db.add(coll); await db.commit(); await db.refresh(coll)
            for title, text in docs:
                await services.ingest_document(db, org_id=org.id, collection_id=coll.id, title=title,
                                               data=text.encode(), filename=title.lower().replace(" ", "-") + ".md",
                                               source_type="seed", created_by=user.id)
        dataset = m.EvalDataset(org_id=org.id, name="Golden Set v1", description="Seeded golden questions")
        db.add(dataset); await db.flush()
        for q, expected, keywords, doc_title, abstain in GOLDEN:
            db.add(m.EvalItem(dataset_id=dataset.id, org_id=org.id, question=q, expected_answer=expected,
                              expected_keywords=keywords, expected_document_title=doc_title, should_abstain=abstain))
        await db.commit()
        # two GST invoices (intra-state Karnataka -> CGST+SGST)
        await services.create_invoice(db, org, "starter", "pay_seed_001")
        await services.create_invoice(db, org, "growth", "pay_seed_002")
        await db.commit()
        # traces from real queries through the pipeline
        for q in ["How many days of annual leave do employees receive?",
                  "How does hybrid retrieval work in CiteVault?",
                  "What GST rate is charged on plans?"]:
            result = await services.run_query(db, org=org, user_id=user.id, role="owner", question=q, use_cache=False)
            result.pop("_selected", None); result.pop("_candidates", None)
        await services.audit(db, org.id, DEMO_EMAIL, "seed.completed", {"collections": 3})
        await db.commit()
        return {"seeded": True, "org_id": org.id, "user_id": user.id}

if __name__ == "__main__":
    import asyncio, json
    from app.db import init_db
    async def _main():
        await init_db()
        print(json.dumps(await seed_demo()))
    asyncio.run(_main())
