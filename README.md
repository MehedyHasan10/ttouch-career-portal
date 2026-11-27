# TTouch Career Portal — Full-Stack Starter

A runnable **starter implementation**, not a production-certified recruitment platform.

## Stack
- Frontend: Next.js 14 App Router, TypeScript, Tailwind CSS, react-hot-toast, React Hook Form + Zod
- Backend: Node.js, Express, TypeScript, Zod, JWT HTTP-only cookies, Multer
- Database: PostgreSQL, Prisma ORM
- Optional SMTP for invitation and reset emails

## Quick start

1. Install **Node.js 20+** and **PostgreSQL**. Create an empty database named `ttouch_career`.
2. Backend:
   ```bash
   cd backend
   cp .env.example .env
   npm install
   npx prisma generate
   npx prisma migrate dev --name init
   npm run db:seed
   npm run dev
   ```
   Edit `backend/.env` first: DATABASE_URL, a random 32+ character JWT_SECRET, ADMIN_EMAIL and a strong ADMIN_PASSWORD. The seed script refuses the placeholder password.
3. Frontend (another terminal):
   ```bash
   cd frontend
   cp .env.example .env.local
   npm install
   npm run dev
   ```
4. Open http://localhost:3000 and sign in using the seeded admin credentials.

Windows PowerShell: use `Copy-Item .env.example .env` and `Copy-Item .env.example .env.local` instead of `cp`.

## Included
- Candidate registration, login, logout, forgot/reset password
- Department and job creation, listing, publish/close
- Team member listing and admin creation
- CV upload (PDF/DOC/DOCX) and authenticated downloads
- Applications and application status management
- Opt-in talent pool
- Exam creation with MCQ/descriptive questions and email invitations
- Timed exam submission, MCQ automatic scoring, descriptive human scoring
- Interview scheduling and email invitation
- Mobile-first Tailwind UI and react-hot-toast feedback

## Important gaps / roadmap
1. **AI grading and CV parsing/autofill are NOT implemented.** Human descriptive grading is included. Add a rubric-driven AI provider with explicit review and appeal processes.
2. **gRPC is NOT implemented.** The starter is a modular HTTP backend. Extract internal services and add `.proto` contracts after stabilizing the domain.
3. File storage uses **local disk**, not object storage; replace with private S3-compatible storage, antivirus scanning and signed URLs before deployment. File MIME validation should include magic-byte checks.
4. Image upload is represented by image URLs in team profiles. Candidate profile image upload is not implemented.
5. **Screenshot/Snipping Tool blocking is not achievable reliably in normal browsers.** The app logs tab visibility/blur; use supervised assessments for high-stakes exams.
6. Exam answers currently submit at the end, not autosaved. Add server-side draft persistence, time expiry enforcement on server, recovery, and idempotent submissions.
7. SMTP credentials are optional; in development emails are logged to the backend console, including password-reset URLs and exam invitations. Configure SMTP before actual use.
8. Production hardening: CSRF protection for cookie-authenticated writes, email verification, session revocation, password policy, CAPTCHA, upload scanning, strict file access, pagination, audit logs, comprehensive RBAC, privacy/retention policies, tests, monitoring, and rate limits for exams.
9. Admin team management supports create/list; edit/delete UI, department CRUD beyond create, exam question editing, reviewer assignment, and advanced analytics are future work.
10. Client exam UI does not autosubmit at time expiry; improve with server-enforced deadline and recovery.

## Deployment
Do not expose this starter publicly with default settings. Put the API behind HTTPS and a reverse proxy, set NODE_ENV=production, configure allowed origin and cookies, object storage, SMTP, and a managed database. Add automated tests and security review.


## Extended capabilities

- `POST /api/resumes` parses PDF or DOCX text, returns candidate-reviewable field suggestions; it never silently overwrites the user's profile.
- `GET/PATCH /api/profile` candidate data; `/profile` page for review and saving.
- `GET /api/resumes/:id/parsed` gets extracted metadata for authorized users.
- `PUT /api/exam/:token/autosave` and `GET /api/exam/:token/saved` support draft recovery while the attempt is active.
- `POST /api/admin/attempts/:id/ai-evaluate` uses `OPENAI_API_KEY` to generate descriptive-answer score suggestions, not final scores.
- `PATCH /api/admin/answers/:id` sets human marks; `POST /api/admin/attempts/:id/finalize` approves complete reviews; `/admin/reviews` provides UI.
- `ENABLE_GRPC=true` starts `RecruitmentInternal` from `backend/proto/recruitment.proto` on loopback port 50051. gRPC is an internal service example, not a browser API. For production, require mTLS, authorization, and service isolation.

**Setup:** Install Node.js 20+, PostgreSQL 15+. Run `docker compose up -d`, then `cd backend && npm install && cp .env.example .env` and set a strong JWT secret and DATABASE_URL. Run `npx prisma generate && npx prisma migrate dev --name init && npm run db:seed && npm run dev`. In another terminal `cd frontend && npm install && cp .env.example .env.local && npm run dev`. Configure SMTP and OPENAI_API_KEY for real email and AI grading. No secret is bundled.

**Limitations:** Browser copy/context-menu controls are only deterrents, and screenshots cannot be reliably blocked. Legacy `.doc` is rejected; use PDF/DOCX. Scanned PDFs need OCR. Local disk CV storage is for development, not production. See PROJECT_STATUS.md.
