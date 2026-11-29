# Hospital Management System (HMS)
**Hospital Management System (HMS)** · Classification: System / Application
> Project overview and scope. This repository includes the implementation source code (backend and frontend). The default branch holds an earlier snapshot; the current implementation, tests and release records are on the branch `qualify/supabase-free-20261127`.

## Project Overview
A comprehensive platform to manage a hospital, with 11 units and 8 user roles in scope, Arabic/English. The design target is 10,000+ registered patients. The evidence so far is a bounded local benchmark with 10,000 fictional patients, documented as docs/testing/PERFORMANCE-QUALIFICATION.md on the branch `qualify/supabase-free-20261127` (not on this branch). It is not a measured hosted capacity.

## Highlights
- Modular Monolith (NestJS + PostgreSQL + Prisma) covering reception, medical record, pharmacy, laboratory, and billing
- Role-Based Access Control (RBAC) across 8 different user roles
- Resilient-by-default design that operates reliably despite power and internet fluctuations

## Role
Design and development of hospital management modules and interfaces, taking into account different roles, local operational requirements, and bilingual support.

## Technologies Used
NestJS, TypeScript, PostgreSQL, Prisma, React, JWT

Details in [TECHSTACK.md](./TECHSTACK.md).
