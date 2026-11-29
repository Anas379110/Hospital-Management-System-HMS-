# Local versus published state, 29 November 2026

Published and parked: remote head dc0deee3ef2f3e877bd2584ea77b382f577ee89f in the original repository (PR 40). Nothing below is published. Publication is parked until a safe replacement route exists.

Local candidate chain, applied in this order on dc0deee3:
1. Patient search B (ZIP 85762c1c...) plus test-only v2 delta (ec201084...).
2. Dialog accessibility delta (ZIP fc9d3d83...): EncounterDelete.tsx, DepartmentSetup.tsx and browser tests. Applies cleanly with patch -p1 on the tree that contains steps 1, 3 and 4.
3. Dependency OptionA test record (ZIP 9ab490ef...): tripwire guard and record, no dependency change.
4. Product policy delta (ZIP 39214c8e...): Admin-only DOB/gender correction with redacted audit; zero-responsibility invoice stays open.

Not part of the chain: parked diagnostic v2 and P2.

Qualification of the consolidated tree is local only: fictional data, disposable PostgreSQL 17.12 and 18.7, Chromium. No hosted CI, human UAT, or live DB. See the delta README for exact commands and logs.
