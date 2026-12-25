"use client";
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { api, del, errMsg, patch, post, put, upload } from "@/lib/api";
import { bytes, ist } from "@/lib/format";
import { asList, str, type Collection, type Doc, type Job, type Member, type Rec } from "@/lib/types";
import { useLoad } from "@/lib/useLoad";
import SpatialCanvas from "@/components/SpatialCanvas";
import { Button, Sheet, EmptyState, ErrorBox, Field, Input, FocusSheet, PlateHead, Stamp, Select, Skeleton, StatusStamp, Ledger, Textarea } from "@/components/ui";

interface AclEntry { user_id?: string; email?: string; role?: string; permission?: string; [k: string]: unknown }

export default function KnowledgePage() {
  const collections = useLoad(async () => asList<Collection>(await api("/collections"), "collections"));
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = (collections.data ?? []).find((c) => c.id === activeId) ?? collections.data?.[0] ?? null;
  const docs = useLoad(async () => active
    ? asList<Doc>(await api(`/documents?collection_id=${encodeURIComponent(active.id)}`), "documents") : [], [active?.id]);
  const jobs = useLoad(async () => asList<Job>(await api("/jobs"), "jobs"));
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [editing, setEditing] = useState<Collection | null>(null);
  const [aclFor, setAclFor] = useState<Collection | null>(null);
  const [url, setUrl] = useState("");
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const hasActiveJob = (jobs.data ?? []).some((j) => ["queued", "running", "processing", "pending", "indexing"].includes(j.status.toLowerCase()));
  useEffect(() => {
    if (!hasActiveJob) return;
    const t = setInterval(() => { void jobs.reload(); void docs.reload(); }, 4000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasActiveJob]);

  async function guard(fn: () => Promise<string>) {
    setError(null); setNotice(null);
    try { setNotice(await fn()); } catch (e) { setError(errMsg(e)); }
  }
  async function uploadFiles(files: FileList | File[]) {
    if (!active) { setError("Create or select a collection before uploading."); return; }
    for (const file of Array.from(files)) {
      setUploading(file.name); setError(null);
      const form = new FormData();
      form.append("file", file); form.append("collection_id", active.id);
      try {
        await upload("/documents/upload", form);
        setNotice(`“${file.name}” uploaded to ${active.name}. Indexing job queued.`);
      } catch (e) { setError(`${file.name}: ${errMsg(e)}`); }
    }
    setUploading(null);
    void docs.reload(); void jobs.reload(); void collections.reload();
  }
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files.length) void uploadFiles(e.dataTransfer.files); };

  return (
    <div>
      <PlateHead title="Knowledge" sub="Collections scope both retrieval and permissions. Upload documents or add a URL; indexing runs as a tracked job."
        action={<Button onClick={() => setShowNew(true)}>New collection</Button>} />
      {error && <div className="mb-4"><ErrorBox message={error} /></div>}
      {notice && <p role="status" className="mb-4 border border-ink/30 bg-lime/5 px-4 py-3 text-sm text-ink">{notice}</p>}
      {collections.error && <ErrorBox message={collections.error} onRetry={collections.reload} />}
      {collections.loading && !collections.data && <Skeleton rows={4} />}
      {collections.data?.length === 0 && (
        <EmptyState title="No collections yet" body="A collection is a permission-scoped set of documents — for example “HR policies” or “Customer contracts”."
          action={<Button onClick={() => setShowNew(true)}>Create your first collection</Button>} />
      )}
      {(collections.data?.length ?? 0) > 0 && (
        <div className="grid gap-4 xl:grid-cols-[300px_1fr]">
          <div className="space-y-2">
            {(collections.data ?? []).map((c) => (
              <Sheet key={c.id} pin={active?.id === c.id} className={`p-4 ${active?.id === c.id ? "bg-lime/25" : ""}`}>
                <button onClick={() => setActiveId(c.id)} className="w-full text-left">
                  <span className="font-semibold">{c.name}</span>
                  {c.description && <span className="mt-0.5 block truncate text-sm text-faint">{c.description}</span>}
                  <span className="tnum mt-2 block text-xs text-faint">
                    {typeof c.document_count === "number" ? `${c.document_count} documents` : "Documents"}
                    {typeof c.chunk_count === "number" ? ` · ${c.chunk_count} passages` : ""}
                    {c.visibility ? ` · ${c.visibility}` : ""}
                  </span>
                </button>
                <div className="mt-3 flex gap-2 border-t border-rule pt-3">
                  <button onClick={() => setAclFor(c)} className="text-sm font-medium text-ink">Access (ACL)</button>
                  <button onClick={() => setEditing(c)} className="text-sm font-medium text-ultra">Edit</button>
                  <button className="ml-auto text-sm font-medium text-stamp" onClick={() => {
                    if (confirm(`Delete collection “${c.name}” and its documents? This cannot be undone.`))
                      void guard(async () => { await del(`/collections/${c.id}`); await collections.reload(); return `Collection “${c.name}” deleted.`; });
                  }}>Delete</button>
                </div>
              </Sheet>
            ))}
          </div>

          <div className="min-w-0 space-y-4">
            <Sheet className="p-5">
              <h2 className="text-base">Add to {active?.name}</h2>
              <div onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}
                className={`mt-3 border-2 border-dashed px-6 py-8 text-center transition ${dragging ? "border-ultra bg-ultra/5" : "border-rule bg-draft"}`}>
                <p className="font-medium">{uploading ? `Uploading ${uploading}…` : "Drag and drop documents here"}</p>
                <p className="mt-1 text-sm text-faint">PDF, DOCX, TXT or Markdown — whatever your API accepts. Files are indexed as tracked jobs.</p>
                <input ref={fileRef} type="file" multiple className="hidden" aria-label="Choose documents to upload"
                  onChange={(e) => { if (e.target.files?.length) void uploadFiles(e.target.files); e.target.value = ""; }} />
                <Button variant="ghost" className="mt-4" disabled={!!uploading} onClick={() => fileRef.current?.click()}>Choose files</Button>
              </div>
              <form className="mt-4 flex gap-2" onSubmit={(e: FormEvent) => {
                e.preventDefault(); if (!active || !url.trim()) return;
                void guard(async () => {
                  await post("/documents/url", { url: url.trim(), collection_id: active.id });
                  setUrl(""); void docs.reload(); void jobs.reload();
                  return "URL submitted. Fetching and indexing run as a job below.";
                });
              }}>
                <Input type="url" required value={url} onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://example.in/policy-page" aria-label="Document URL" />
                <Button type="submit" variant="ghost" className="shrink-0">Add URL</Button>
              </form>
            </Sheet>

            <section>
              <h2 className="mb-3 text-base font-semibold">Documents</h2>
              {docs.error && <ErrorBox message={docs.error} onRetry={docs.reload} />}
              {docs.loading && !docs.data && <Skeleton rows={3} />}
              {docs.data?.length === 0 && <EmptyState title="No documents in this collection" body="Upload a file or add a URL above. Once indexed, its passages can be cited in answers." />}
              {(docs.data?.length ?? 0) > 0 && (
                <SpatialCanvas worldW={1500} worldH={Math.max(420, Math.ceil((docs.data?.length ?? 0) / 3) * 230 + 80)}
                  label="Pinned document sheets" className="mb-4 h-[420px]">
                  {(docs.data ?? []).map((d, i) => (
                    <article key={d.id} data-nopan className="sheet sheet-pin absolute overflow-hidden p-5"
                      style={{ left: 48 + (i % 3) * 480, top: 48 + Math.floor(i / 3) * 230, width: 430, height: 196,
                        transform: `rotate(${i % 2 ? 0.6 : -0.6}deg)` }}>
                      <p className="micro flex justify-between text-ultra"><span>Sheet {String(i + 1).padStart(2, "0")}</span><span className="text-faint">{ist(d.created_at)}</span></p>
                      <h3 className="mt-2 line-clamp-2 text-lg leading-snug">{str(d.title ?? d.filename ?? d.name, "Untitled document")}</h3>
                      {d.source_url && <p className="mt-1 truncate text-xs text-faint">{d.source_url}</p>}
                      <div className="mt-3 flex items-center gap-2"><StatusStamp status={d.status} />
                        <span className="tnum text-xs text-faint">{d.page_count ?? "—"} pages · {d.chunk_count ?? "—"} passages</span></div>
                      {d.error && <p className="mt-2 text-xs text-stamp">{d.error}</p>}
                    </article>
                  ))}
                </SpatialCanvas>
              )}
              {(docs.data?.length ?? 0) > 0 && (
                <Ledger head={["Document", "Status", "Pages", "Passages", "Added", ""]}>
                  {(docs.data ?? []).map((d) => (
                    <tr key={d.id} className="hover:bg-draft">
                      <td className="max-w-[280px] px-4 py-3">
                        <span className="block truncate font-medium">{str(d.title ?? d.filename ?? d.name, "Untitled document")}</span>
                        {d.source_url && <span className="block truncate text-xs text-faint">{d.source_url}</span>}
                        {d.error && <span className="block text-xs text-stamp">{d.error}</span>}
                      </td>
                      <td className="px-4 py-3"><StatusStamp status={d.status} /></td>
                      <td className="tnum px-4 py-3">{d.page_count ?? "—"}</td>
                      <td className="tnum px-4 py-3">{d.chunk_count ?? "—"}{d.size_bytes ? <span className="block text-xs text-faint">{bytes(d.size_bytes)}</span> : null}</td>
                      <td className="px-4 py-3 text-faint">{ist(d.created_at)}</td>
                      <td className="px-4 py-3 text-right">
                        <button className="text-sm font-medium text-stamp" onClick={() => {
                          if (confirm(`Delete “${str(d.title ?? d.filename ?? d.name)}”? Its passages will no longer be cited.`))
                            void guard(async () => { await del(`/documents/${d.id}`); await docs.reload(); await collections.reload(); return "Document deleted."; });
                        }}>Delete</button>
                      </td>
                    </tr>
                  ))}
                </Ledger>
              )}
            </section>

            <section>
              <div className="mb-3 flex items-center gap-2">
                <h2 className="text-base font-semibold">Ingestion jobs</h2>
                {hasActiveJob && <Stamp tone="brass">Live — refreshing every 4 s</Stamp>}
              </div>
              {jobs.error && <ErrorBox message={jobs.error} onRetry={jobs.reload} />}
              {jobs.data?.length === 0 && <p className="text-sm text-faint">No jobs yet.</p>}
              {(jobs.data?.length ?? 0) > 0 && (
                <Ledger head={["Job", "Status", "Progress", "Updated"]}>
                  {(jobs.data ?? []).slice(0, 15).map((j) => (
                    <tr key={j.id} className="hover:bg-draft">
                      <td className="max-w-[300px] px-4 py-3">
                        <span className="block truncate font-medium">{str(j.document_title ?? j.kind ?? j.type, "Ingestion")}</span>
                        <span className="mono block truncate text-xs text-faint">{j.id}</span>
                        {j.error && <span className="block text-xs text-stamp">{j.error}</span>}
                      </td>
                      <td className="px-4 py-3"><StatusStamp status={j.status} /></td>
                      <td className="px-4 py-3">
                        {typeof j.progress === "number"
                          ? <span className="flex items-center gap-2"><span className="h-1.5 w-24 overflow-hidden bg-rule">
                              <span className="block h-full bg-ultra" style={{ width: `${Math.min(100, j.progress <= 1 ? j.progress * 100 : j.progress)}%` }} /></span>
                              <span className="tnum text-xs text-faint">{Math.round(j.progress <= 1 ? j.progress * 100 : j.progress)}%</span></span>
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-faint">{ist(j.updated_at ?? j.created_at)}</td>
                    </tr>
                  ))}
                </Ledger>
              )}
            </section>
          </div>
        </div>
      )}

      {(showNew || editing) && (
        <CollectionForm initial={editing} onClose={() => { setShowNew(false); setEditing(null); }}
          onSaved={async (msg) => { setShowNew(false); setEditing(null); setNotice(msg); await collections.reload(); }} />
      )}
      {aclFor && <AclEditor collection={aclFor} onClose={() => setAclFor(null)} />}
    </div>
  );
}

function CollectionForm({ initial, onClose, onSaved }: { initial: Collection | null; onClose: () => void; onSaved: (msg: string) => void }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [visibility, setVisibility] = useState(initial?.visibility ?? "private");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <FocusSheet title={initial ? "Edit collection" : "New collection"} onClose={onClose}>
      <form className="space-y-4" onSubmit={async (e: FormEvent) => {
        e.preventDefault(); setBusy(true); setError(null);
        try {
          const body = { name: name.trim(), description: description.trim() || undefined, visibility };
          if (initial) { await patch(`/collections/${initial.id}`, body); onSaved(`Collection “${name}” updated.`); }
          else { await post("/collections", body); onSaved(`Collection “${name}” created. Upload documents to index them.`); }
        } catch (err) { setError(errMsg(err)); setBusy(false); }
      }}>
        {error && <ErrorBox message={error} />}
        <Field label="Name"><Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="HR policies" /></Field>
        <Field label="Description"><Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What belongs here, and who should ask against it?" /></Field>
        <Field label="Visibility">
          <Select value={visibility} onChange={(e) => setVisibility(e.target.value)}>
            <option value="private">Private — only people on the ACL</option>
            <option value="workspace">Workspace — all members</option>
          </Select>
        </Field>
        <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : initial ? "Save changes" : "Create collection"}</Button></div>
      </form>
    </FocusSheet>
  );
}

function AclEditor({ collection, onClose }: { collection: Collection; onClose: () => void }) {
  const acl = useLoad(async () => asList<AclEntry>(await api(`/collections/${collection.id}/acl`), "acl", "entries", "members"));
  const members = useLoad(async () => asList<Member>(await api("/members"), "members"));
  const [rows, setRows] = useState<AclEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const current = rows ?? acl.data ?? [];
  const setRole = (email: string, role: string) => {
    setSaved(false);
    setRows((prev) => {
      const base = [...(prev ?? acl.data ?? [])];
      const i = base.findIndex((r) => (r.email ?? r.user_id) === email);
      if (role === "none") return base.filter((_, j) => j !== i);
      if (i >= 0) base[i] = { ...base[i], role, permission: role };
      else base.push({ email, role, permission: role });
      return base;
    });
  };
  return (
    <FocusSheet title={`Access — ${collection.name}`} onClose={onClose}>
      <p className="text-sm text-faint">Only people listed here (or workspace members, if visibility allows) can retrieve passages from this collection. Changes apply to the next query.</p>
      {acl.error && <div className="mt-3"><ErrorBox message={acl.error} onRetry={acl.reload} /></div>}
      {error && <div className="mt-3"><ErrorBox message={error} /></div>}
      {saved && <p role="status" className="mt-3 border border-ink/30 bg-lime/5 px-4 py-3 text-sm text-ink">Access list saved.</p>}
      {(acl.loading || members.loading) && <div className="scan mt-4 h-24" aria-busy="true" />}
      <ul className="mt-4 divide-y divide-rule">
        {(members.data ?? []).map((m) => {
          const entry = current.find((r) => r.email === m.email || r.user_id === m.id);
          return (
            <li key={m.id} className="flex items-center gap-3 py-3 text-sm">
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{m.name || m.email}</span>
                <span className="block truncate text-xs text-faint">{m.email} · workspace {m.role}</span></span>
              <Select aria-label={`Access for ${m.email}`} className="w-36 shrink-0"
                value={String(entry?.role ?? entry?.permission ?? "none")}
                onChange={(e) => setRole(m.email, e.target.value)}>
                <option value="none">No access</option>
                <option value="viewer">Can ask</option>
                <option value="editor">Can edit docs</option>
                <option value="admin">Collection admin</option>
              </Select>
            </li>
          );
        })}
      </ul>
      {members.data?.length === 0 && <p className="mt-3 text-sm text-faint">No workspace members found. Invite people under Settings first.</p>}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Close</Button>
        <Button disabled={busy || rows === null} onClick={async () => {
          setBusy(true); setError(null);
          try {
            const payload: Rec = { entries: current };
            await put(`/collections/${collection.id}/acl`, payload);
            setSaved(true); await acl.reload();
          } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
        }}>{busy ? "Saving…" : "Save access list"}</Button>
      </div>
    </FocusSheet>
  );
}
