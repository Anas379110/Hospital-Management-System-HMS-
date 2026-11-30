# Hospital Management System

Bilingual React/MUI frontend with NestJS, Prisma and PostgreSQL backend. This is a real software project tested with fictional data. Do not enter real patient, staff or payment information in the public demonstration. No hospital-readiness claim or compliance certification is made.

Public fictional demonstration: https://hms-isolated-qualification.onrender.com/

The demo runs on a free Render instance that sleeps when idle. The first load after a quiet period can take up to 1 minute. Wait for the page to appear, then choose "Start a private demo workspace". Later loads are fast.

The public release uses isolated visitor workspaces, eight fictional roles, API authorization, transactional audit for covered business writes and cleanup-readiness protection. Free hosting may take 50 seconds or longer to wake. Workspaces expire after 24 hours idle; physical cleanup can be delayed by provider downtime. See [operations](docs/release/ISOLATED-DEMO-OPERATIONS.md) and [cleanup readiness](backend/prisma/demo/CLEANUP-READINESS.md) for the exact boundary and limits.

Current workflows include patient registration/search/encounters, appointments, department/bed display and admissions, pharmacy, lab/radiology test orders, manually recorded fictional billing and admin-only test-user management. Capability groups are represented, not all original requirements completed. Concrete missing/partial functionality includes national-ID duplicate checks. Appointment completed/no-show transitions, Admin department/bed administration, maintenance-state control and the department waitlist are implemented per the release records in docs/api/API.md and docs/requirements/TRACEABILITY.md; their hosted status is stated in docs/testing/LOCAL-VS-PUBLISHED.md, not assumed here. Original10kperformance and resilience targets must not be inferred from the public release.

See [current verification](VERIFICATION.md), [requirements with explicit gaps](docs/requirements/TRACEABILITY.md), [API contract](docs/api/API.md), [local10kqualification](docs/testing/PERFORMANCE-QUALIFICATION.md) and [security](SECURITY.md). Historical audit/status/decision documents are retained as history, not current acceptance.

## Local development and checks

Use Node22 and a fresh isolated fictional PostgreSQL database. In backend/frontend run `npm ci --ignore-scripts`. Explicitly generate Prisma from backend, then build backend/frontend. `npm test` runs unit checks. Backend `npm run test:e2e` is actual HTTP with mocked services/DB, not real PostgreSQL. Real-DB/browser runners apply migrations and create fictional retained records. Read each runner's guards and setup before use; never use a live database.

After backend build, `node test-real-postgres/export-openapi.mjs --check` checks the repository's generated route/DTO/role reference without a DB. The live Swagger view still lacks complete DTO schemas. No hidden architecture change is made by the offline generator.

All resources for this public demonstration deployment must remain free. No payment gateway, real financial processing or clinical advice is provided. The release record docs/release/ISOLATED-DEMO-OPERATIONS.md names 2ad6bb2 as the hosted source (27 November), docs/api/API.md records b0905cc as verified on hosted at that time for department and waitlist features (not a current verification), and VERIFICATION.md records hosted verification of 006bdc7 on 28 November 08:48 as the latest hosted entry. The live health endpoint returns only {"ok":true} and does not expose a commit, so this documentation does not choose between them; treat the hosted commit as unverified until the deployment reports it. Everything in docs/testing/LOCAL-VS-PUBLISHED.md is local and not published.
