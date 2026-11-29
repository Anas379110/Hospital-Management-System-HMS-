# R18A pure assembly core, review only

This is the first local source candidate after the accepted assembly-first plan, not a complete kit builder or Windows execution proposal. Nothing was published. No workflow changed, no listener or app started. No START.cmd, STOP.cmd or CHECK.cmd is included. No dependency, lockfile, app or runtime CLI change.

Files added under tools/windows-kit:

- assemble.mjs exports assemble({input, output, sourceTree, buildIdentity, expectedFiles}). No CLI entry point. The caller must supply an independently reviewed, sorted inventory of exact path/byte/SHA256 entries. It refuses missing, extra or changed files, unsafe Windows names, case collisions in file or directory components, symlinks, hardlinks, reserved/private/staging artifacts and launcher wrappers. Fresh output and disjoint canonical roots are required. Copies bytes into an independent tree, compares source and output inventories, then writes unsigned manifest.json marked assembly-only-not-runnable-qualification. Partial output is retained if a later copy or verification fails. It never deletes an output.
- assemble.test.mjs contains 32 fixture tests. Current local Linux Node test result: 32 passed, zero failed. Fixtures delete only their own mkdtemp directories; production assembly never deletes output.

Important limits

This is a controlled immutable-build-input assembly primitive, not a hostile concurrent filesystem sandbox. lstat/read operations have race windows. Reparse/NTFS behavior, native engine/DLL loads and Windows file semantics are not proven by these Linux fixtures. Do not use this function to make private data directories, validate user-supplied hostile trees or certify atomic path security. The P2 private-target adapter remains a separate gate.

The generic assembler's filename exclusions are defense in depth, not a secret detector. Its explicit inventory must be built from a narrow recipe that selects only approved components. A caller that builds expectedFiles from arbitrary input defeats the intended exact-input control. Tests do this only to create synthetic fixtures. No such production caller is included yet.

Not yet implemented: pinned download/hash/extraction recipe, production-only dependency closure assembly, license-text coverage review, platform-specific Windows relocation/load-check adapter, complete kit layout requirements, distributable archive or any launch wrapper. Existing prepare.ps1 hashes are planning inputs only, not verified by this core. This core should not be treated as a source acceptance request for a Windows run.

Next source-only steps after review: fixed component recipe using existing pinned archives verified before extraction, independent approved inventory, production dependency/native asset materialization and exact notices inventory. Any later Windows load check needs its own bounded source acceptance and must not execute app/listener code.

Runtime start remains blocked by private-target ACL/normal-user/second-user-negative tests and bounded-stop design. Recovery follows separately. Doctor was recorded as not implemented; other Windows roles beyond Reception/Admin and the clinical chain remain unqualified. Historical audit split remains 21 full including 5 high versus runtime-only 6 moderate, no current clean-security claim.
