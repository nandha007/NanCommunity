# NanCommunity — Project Summary & Resume Guide

Use this document to resume work on **NanCommunity** anytime, anywhere—from any device, IDE, or AI agent session.

---

## 1. Live Environment & Cloud Resources

| Resource | Value |
| --- | --- |
| **App Name** | NanCommunity |
| **Live URL (Cloud Run)** | https://nancommunity-290285729781.asia-east1.run.app |
| **Alternate Cloud Run URL** | https://nancommunity-tbbbabjwya-de.a.run.app |
| **GitHub Repository** | https://github.com/nandha007/NanCommunity |
| **Google Cloud Project ID** | `global-theater-54flp` (Starter Tier — \$0, no billing account attached) |
| **Google Cloud Region** | `asia-east1` |
| **Firestore Database ID** | `nancommunity-db` (Firestore Enterprise, free-tier-limited) |
| **Firebase Web App ID** | `1:290285729781:web:4468aea798cf01a7e392bc` |
| **Auth Provider** | Firebase Authentication — Google Sign-In (first signed-in user bootstraps as `admin`) |

---

## 2. Why TypeScript + Node.js?

- **Single language across frontend and backend:** Domain entities (`User`, `Category`, `Post`, `Reply`, `Vote`, `Bookmark`) and validation rules stay tightly aligned between React and Express.
- **Database portability:** Native support for `firebase-admin/firestore` today and `mysql2/promise` (Cloud SQL for MySQL 8.0) tomorrow via a clean `CommunityRepository` interface—zero frontend changes needed when migrating.
- **Lightweight serverless deployment:** Runs directly on Cloud Run's managed `nodejs22` base image with zero container build overhead, scaling to zero when idle.

---

## 3. Repository Structure

```text
.
├── db/mysql/schema.sql                      # Cloud SQL for MySQL 8.0 DDL (1:1 with Firestore collections)
├── scripts/migrate-firestore-to-mysql.mjs   # One-command Firestore -> MySQL migration CLI
├── server/
│   ├── index.ts                             # Express API, Firebase Admin verifyIdToken, RBAC, static SPA
│   ├── types.ts                             # Shared domain types, rank & badge gamification rules
│   ├── seedData.ts                          # Initial starter spaces, Q&A, ideas, and KB articles
│   ├── utils/sqlExport.ts                   # Generates full .sql dump from repository export
│   └── repositories/
│       ├── CommunityRepository.ts           # Database-agnostic repository contract
│       ├── FirestoreRepository.ts           # Active default adapter (firebase-admin/firestore)
│       ├── MySqlRepository.ts               # Drop-in MySQL 8.0 adapter (DB_DRIVER=mysql)
│       └── factory.ts                       # Selects adapter via DB_DRIVER env var
├── src/
│   ├── App.tsx                              # Community Feed, Q&A, Ideas Roadmap, Knowledge Base, Members
│   ├── index.css                            # Responsive Vanilla CSS design system
│   ├── types.ts                             # Frontend domain types
│   ├── lib/firebase.ts                      # Firebase Auth popup sign-in & structured error helpers
│   ├── lib/api.ts                           # Authenticated API client + JSON/SQL export download
│   └── components/
│       ├── Avatar.tsx                       # User avatar with monogram fallback
│       ├── NewTopicModal.tsx                # Create Question, Product Idea, Discussion, or KB Guide
│       ├── TopicDetailModal.tsx             # Replies, accepted solution, voting, staff moderation
│       └── AdminModal.tsx                   # Profile editor, Spaces manager, Roles, JSON/SQL Data Export
├── server.js                                # Cloud Run entrypoint (`node server.js`)
├── firebase-blueprint.json                  # Canonical data model blueprint
├── firebase-applet-config.json              # Firebase Web App SDK config + Firestore database ID
├── firestore.rules                          # Audited (5/5) least-privilege rules denying direct client access
└── README.md
```

---

## 4. Implemented Features (v1)

- **Spaces (Categories):** Announcements, Q&A & Support, Product Ideas, Tips & Best Practices, Knowledge Base (plus Admin space creation).
- **Q&A & Accepted Solutions:** Filter Unanswered / Solved, mark or unmark an accepted solution (awards +25 pts and `Problem Solver` badge).
- **Product Ideas & Roadmap:** 1-click upvoting, sort by Most Voted, and moderator-managed statuses (`Submitted`, `Under Review`, `Planned`, `In Progress`, `Shipped`, `Declined`).
- **Knowledge Base:** Dedicated self-service guides grid with read-time estimates and full keyword search (`/` shortcut).
- **Gamification:** Automatic reputation points (+10 topic, +5 reply, +2 upvote received, +25 accepted solution), ranks (`Newcomer` → `Explorer` → `Contributor` → `Champion` → `Legend`), and badges.
- **Role-Based Access Control:** First signed-in user becomes `admin`; admins can promote/demote `member`, `moderator`, and `admin` accounts.
- **Security:** All mutations verify Firebase Auth ID tokens on the server (`verifyIdToken`), private emails are stripped from public member endpoints, and `firestore.rules` blocks direct browser client reads/writes (scored 5/5 by independent audit).

---

## 5. How to Migrate from Firestore to Cloud SQL for MySQL Later

1. **Provision Cloud SQL for MySQL 8.0** (on an upgraded/standard GCP project) and create a database named `nancommunity`.
2. **Transfer your data** using either method:
   - **Option A (In-app Admin UI):** Sign in as Admin → open **Admin Panel → Data Export → Download SQL Dump** → import into MySQL (`mysql -h ... -u ... -p nancommunity < nancommunity-export-YYYY-MM-DD.sql`).
   - **Option B (Direct CLI script):**
     ```bash
     MYSQL_HOST=<host> MYSQL_USER=<user> MYSQL_PASSWORD=<pass> MYSQL_DATABASE=nancommunity \
     npm run migrate:mysql
     ```
3. **Switch NanCommunity to MySQL** by setting environment variables on Cloud Run (using Secret Manager for `MYSQL_PASSWORD` on a billed project):
   - `DB_DRIVER=mysql`
   - `MYSQL_HOST` (or `MYSQL_SOCKET_PATH=/cloudsql/<INSTANCE_CONNECTION_NAME>`)
   - `MYSQL_USER`
   - `MYSQL_PASSWORD`
   - `MYSQL_DATABASE=nancommunity`

Zero frontend or API route changes are required.

---

## 6. How to Resume Development Anytime

### Local Setup
```bash
git clone https://github.com/nandha007/NanCommunity.git
cd NanCommunity
npm install
npm run build
npm start
```

### Redeploy to Cloud Run (Starter Tier)
```bash
npm run build
# Prune devDependencies before --no-build upload so node_modules stays compact:
npm prune --omit=dev
CLOUDSDK_CORE_INTERACTIVE_UX_STYLE=OFF gcloud alpha run deploy nancommunity \
  --project=global-theater-54flp --source . --no-build --base-image=nodejs22 \
  --run-upload --region=asia-east1 --allow-unauthenticated \
  --labels=managed-by=antigravity --max=1 --no-cpu-boost --quiet
```

### Suggested v2 Roadmap (Great for Parallel Multi-Agent Work)
- **Email & Slack Notifications:** Weekly space digests and instant reply alerts.
- **Rich Markdown Editor & Image Uploads:** Inline formatting toolbar and Cloud Storage attachments (requires upgraded GCP project).
- **Custom Domain & Brand Theming:** Custom colors, logo upload, and custom `<subdomain>.cloud.run` or third-party domain mapping.
- **SSO / SAML / Zendesk / Salesforce Integration:** Connect customer accounts and escalate unanswered community threads to support tickets.
- **Analytics Dashboard:** Ticket deflection metrics, response SLA tracking, and trending search terms.
