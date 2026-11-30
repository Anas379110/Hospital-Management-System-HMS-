# Dependency advisory review tripwire

Dated29November2026. Current-source local triage only. Not a permanent waiver.

Affected packages are installed; no route that reaches the three mechanisms below was found in current source; update paths exist. This record does not declare the software safe, vulnerabilities fixed, risk accepted or hosted dependencies cleared. Hosted package identity is unattested.

## Findings stay visible

Fresh runtime audit:6moderate affected dependency nodes,0high/critical. Six nodes are @nestjs/common10.4.22, @nestjs/core10.4.22, @nestjs/platform-express10.4.22, @nestjs/schedule4.1.2, @nestjs/swagger7.4.2 and file-type20.4.1. There are3root advisory causes, not6distinct exploit mechanisms.

The earlier full audit had21affected nodes including5high in development/build chains. The approximately15nonruntime nodes and their build/developer exposure were NOT investigated by this runtime triage. Do not substitute runtime-only audit for full audit.

| Cause | Affected installed path | Current-source finding | Published minimum fix |
| --- | --- | --- | --- |
| GHSA-36xv-jgw5-4q75 SSE CR/LF injection | core10.4.22, propagated schedule/swagger/platform-express hits |0SSE methods among56compiled route operations; no known source bridge | core11.1.18 |
| GHSA-5v7r-6r5c-r473 ASF parser infinite loop | common10.4.22 pins file-type20.4.1, FileTypeValidator calls fileTypeFromBuffer | no source file validator/direct detector/upload bridge found | file-type21.3.1 |
| GHSA-j47w-4g3g-c36v known-size ZIP amplification | same common→file-type path | no source bridge found | file-type21.3.2 |

SSE finding requires attacker-influenced message type/id reaching SSE formatting, not ordinary JSON. Tiny ASF inputs can suffice; file-size limits alone are not a fix. No malicious payload or parser exploit was executed.

Backend package-lock SHA256: `0acf0698eb4faaff387e263bc7a4ede7d1af292a0829caa21ca6e76659b55d1b`.
Frontend package-lock SHA256: `a17a6791edd3c8f990221035b7c259fceed2cee0fcd56234b7f94c5f7de002e4`.
Local Node22.23.5, CI Node22. Production runtime not verified.

## How the guard works

`backend/test/unit/dependency-advisory-activation.spec.ts` is discovered by the existing default `npm test` unit suite. It scans all backend/src TS/JS variants, asserts nonempty source/controller files and flags AST identifiers and string-literal activation markers. Aliased imports and namespace-member names remain visible to this syntactic scan. It covers SSE, StreamableFile/MessageEvent review markers, interceptor variants, MulterModule/multer, direct file-type imports and APIs, and literal text/event-stream content types. Some markers are deliberately broader than vulnerable behavior, to require human review rather than silently approve a new path.

A hit means: **reopen advisory triage before merging**, not proof that a vulnerability has been reached. Do not add an allowlist or remove a marker just to pass. Re-evaluate actual inputs, versions, advisories and exposure, then deliberately revise this record and guard.

The unit suite also requires exact installed core/common/file-type versions matching this context. Even a beneficial upgrade fails until triage context is renewed. That is context drift, not a finding of a new vulnerability.

After a fresh backend build, run `node scripts/check-advisory-metadata.mjs` from backend. It resolves paths from its own repository location, inspects compiled controllers without starting the app, and fails on missing dist, missing controllers, zero route operations, SSE metadata, file-named interceptors or dependency-version drift. It is a second manual check, not a newly wired CI step. Existing default unit tests provide the no-build tripwire. Build freshness is the caller's responsibility. This changes no runtime/startup behavior.

## Explicit limits

Static syntactic guard, not data-flow analysis or an enforcement boundary. Computed property/module names, generated/external code, alternative file parsers, raw custom network behavior, middleware hidden behind aliases from another module, dynamically loaded routes or encoded/constructed content types can evade it. Synthetic fixture tests explicitly show one computed-name blind spot. Metadata interceptor names are heuristic, and metadata only sees the local compiled files. The guard can false-positive on harmless identifiers; review rather than weakening it silently. No current-source observation establishes universal unreachability or deployed state.

## Update paths, not implemented

1. Keep findings recorded and reopen triage on any tripwire hit or dependency change. This does not fix installed affected ranges.
2. An isolated file-type21override experiment would cross common10's exact dependency pin and still leave SSE; needs explicit compatibility qualification. Not implemented.
3. Coherent Nest10→11 migration at least11.1.18 plus compatible peers can remove these affected ranges. Express5 routing/query parsing, dynamic-module identity and lifecycle ordering need regression checks. Current generic migration page describes11→12, so do not treat latest12/audit-force as a10→11 patch. Not implemented.

Before any upgrade: compare full lock/peer/engine changes, run unit/mockHTTP/build/lint/OpenAPI/realPG17and18, auth/workspace/transaction/audit rollback/searchB regressions, and EN/AR flows. Any parser abuse regression must be isolated with hard process/worker CPU/memory/time limits, never an in-process loop/bomb. Re-audit afterwards and retain unresolved findings.

## Reviewed primary sources

https://github.com/advisories/GHSA-36xv-jgw5-4q75
https://github.com/advisories/GHSA-5v7r-6r5c-r473
https://github.com/advisories/GHSA-j47w-4g3g-c36v
https://github.com/nestjs/nest/releases/tag/v11.1.18
https://github.com/sindresorhus/file-type/releases/tag/v21.3.2
https://github.com/nestjs/docs.nestjs.com/blob/ba85c6a2/content/migration.md

No dependency edits, suppression, upgrade, deployment, key/account/schema change, or product-policy change accompanies this record.

## Classification note

HMS is a real project tested with fictional data. Dependency exposure is therefore not deferred because the public deployment is a demonstration. The dependency upgrade stays an open decision with the documented options and their impact; no upgrade is applied and none is scheduled by this note.

## Renewed triage after the Nest 11 runtime upgrade, 2026-11-30

Installed runtime versions are now @nestjs/core 11.2.12, @nestjs/common 11.2.12 (express 5.2.1, body-parser 2.4.0) and file-type 21.3.4. Each version is at or above the fixed version in the table above (core 11.1.18, file-type 21.3.2). `npm audit --omit=dev` reports 0 vulnerabilities, down from 6 moderate nodes. The activation-marker scan is unchanged and still passes with no hits, so no SSE, file-detection or upload path was introduced. The version tripwire now expects the versions above; it is a drift detector and still fails on any later change.

The full audit still reports 3 moderate build-tooling findings (@nestjs/cli via glob and minimatch). They are not in the production tree.

This is a version-drift review, not a claim that no vulnerability exists. Local audit output only; no CI run is recorded here.
