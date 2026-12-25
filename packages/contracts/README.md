# @citevault/contracts
TypeScript types + endpoint constants for the CiteVault AI API. Source of truth
for the web app; mirrors `apps/api` response shapes exactly. Cookie mutations
must send `X-Requested-With: XMLHttpRequest` (see `CSRF_HEADER`).
