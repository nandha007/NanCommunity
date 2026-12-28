# NanCommunity — Project Summary & Resume Guide (v2.0)

Use this document to resume work on **NanCommunity** anytime, anywhere—from any device, IDE, or AI agent session.

---

## 1. Live Environment & Cloud Resources

| Resource | Value |
| --- | --- |
| **App Name** | NanCommunity |
| **Custom Live URL** | https://nancommunity.cloud.run |
| **Default Cloud Run URL** | https://nancommunity-290285729781.asia-east1.run.app |
| **GitHub Repository** | https://github.com/nandha007/NanCommunity |
| **Google Cloud Project ID** | `global-theater-54flp` (Starter Tier — \$0, no billing account attached) |
| **Google Cloud Region** | `asia-east1` |
| **Firestore Database ID** | `nancommunity-db` (Firestore Enterprise, free-tier-limited) |
| **Firebase Web App ID** | `1:290285729781:web:4468aea798cf01a7e392bc` |
| **Auth Provider** | Firebase Authentication — Google Sign-In (first signed-in user bootstraps as `admin`) |

---

## 2. Why TypeScript + Node.js?

- **Single language across frontend and backend:** Shared domain interfaces (`User`, `Category`, `Post`, `Reply`, `Vote`, `Bookmark`, `Notification`, `SpaceSubscription`, `CommunitySettings`, `CommunityAnalytics`) keep client and server strictly aligned.
- **Database portability:** Clean `CommunityRepository` abstraction supporting `FirestoreRepository` (default) and `MySqlRepository` (`DB_DRIVER=mysql` against Cloud SQL for MySQL 8.0) with zero frontend changes.
- **Lightweight Cloud Run hosting:** Runs directly on Cloud Run's managed `nodejs22` base image with zero container build overhead, scaling to zero when idle.

---

## 3. Repository Structure

```text
.
├── db/mysql/schema.sql                      # Cloud SQL for MySQL 8.0 DDL (9 tables, 1:1 with Firestore)
├── scripts/migrate-firestore-to-mysql.mjs   # One-command Firestore -> MySQL migration CLI
├── server/
│   ├── index.ts                             # Express API, Firebase Admin verifyIdToken, RBAC, static SPA
│   ├── types.ts                             # Shared domain models, gamification & settings types
│   ├── seedData.ts                          # Starter spaces, Q&A, product ideas, and KB guides
│   ├── utils/
│   │   ├── sqlExport.ts                     # Full MySQL .sql dump exporter (all 9 tables)
│   │   └── webhook.ts                       # SSRF-safe HTTPS outgoing webhook dispatcher (Slack/Discord/Zapier)
│   └── repositories/
│       ├── CommunityRepository.ts           # Database-agnostic repository interface + analytics calculator
│       ├── FirestoreRepository.ts           # Active Firestore adapter (firebase-admin/firestore)
│       ├── MySqlRepository.ts               # Drop-in MySQL 8.0 adapter (DB_DRIVER=mysql)
│       └── factory.ts                       # Adapter factory via DB_DRIVER env var
├── src/
│   ├── App.tsx                              # Community Feed, Q&A, Ideas Roadmap, KB, Members, Insights
│   ├── index.css                            # Responsive Vanilla CSS design system + dynamic brand theming
│   ├── types.ts                             # Frontend domain types
│   ├── lib/
│   │   ├── firebase.ts                      # Firebase Auth popup sign-in & structured error helpers
│   │   └── api.ts                           # Authenticated API client + JSON/SQL export download
│   └── components/
│       ├── Avatar.tsx                       # User avatar with deterministic monogram fallback
│       ├── MarkdownRenderer.tsx             # Pure React XSS-safe Markdown renderer + copyable code blocks
│       ├── MarkdownToolbar.tsx              # Write/Preview Markdown editor toolbar
│       ├── NotificationBell.tsx             # Real-time topbar notification dropdown
│       ├── AnalyticsView.tsx                # Community Insights & Ticket-Deflection dashboard
│       ├── NewTopicModal.tsx                # Topic composer with Markdown toolbar & live preview
│       ├── TopicDetailModal.tsx             # Replies, accepted solution, voting, moderation & support escalation
│       └── AdminModal.tsx                   # Profile, Spaces, Member Roles, Branding & Webhooks, Data Export
├── server.js                                # Cloud Run entrypoint (`node server.js`)
├── firebase-blueprint.json                  # Canonical data model blueprint (9 collections)
├── firebase-applet-config.json              # Firebase Web App SDK config + Firestore database ID
├── firestore.rules                          # Audited least-privilege rules denying direct client access
└── README.md
```

---

## 4. Implemented Features (v1 + v2)

### Core Community (v1)
- **Spaces & Feed:** Announcements, Q&A & Support, Product Ideas, Tips & Best Practices, Knowledge Base (plus Admin space creation).
- **Q&A & Accepted Solutions:** Filter Unanswered / Solved, mark accepted answers (+25 pts & `Problem Solver` badge).
- **Product Ideas & Roadmap:** 1-click upvoting, sort by Most Voted, and moderator roadmap statuses (*Submitted → Under Review → Planned → In Progress → Shipped → Declined*).
- **Knowledge Base & Instant Search:** Guides grid with read-time indicators and `/` search shortcut.
- **Gamification & RBAC:** Reputation points, progressive ranks (*Newcomer → Explorer → Contributor → Champion → Legend*), earned badges, and Admin/Moderator role management.

### v2 Upgrades (Built with Parallel Multi-Agent Execution)
- **Rich Markdown Editor & Safe Renderer:** Pure React Markdown rendering (headings, bold/italic, lists, blockquotes, safe HTTPS links, copyable fenced code blocks) plus Write/Preview formatting toolbar on topics and replies.
- **In-App Notifications & Space Subscriptions:** Topbar Notification Bell alerts members on replies, accepted solutions, product idea status updates, support escalations, and new posts in followed spaces; Follow/Following toggle per space.
- **Community Insights & Ticket-Deflection Analytics:** Dedicated **Insights** view showing Q&A resolution rate, estimated deflected support tickets, Product Idea roadmap pipeline, Space activity breakdown, trending tags, top problem solvers, and an Unanswered SLA triage queue.
- **Live Brand Theming & Outgoing Webhooks (Admin Panel):** Customize community name, hero tagline, primary brand accent color (live CSS theming), global announcement banner, and SSRF-protected HTTPS outgoing webhooks (Slack/Discord/Zapier) for new questions, product ideas, and staff support escalations.
- **Support Escalation Workflow:** Moderators/admins can escalate open questions to support directly from Topic Detail (triggers configured webhook, notifies author, and copies a structured ticket summary to clipboard).

---

## 5. Migrating from Firestore to Cloud SQL for MySQL Later

1. **Provision Cloud SQL for MySQL 8.0** (on an upgraded/standard GCP project) and create a database named `nancommunity`.
2. **Transfer your data (all 9 collections/tables):**
   - **Option A (In-app Admin UI):** Sign in as Admin → **Admin Panel → Data Export → Download SQL Dump** → import into MySQL (`mysql -h ... -u ... -p nancommunity < nancommunity-export-YYYY-MM-DD.sql`).
   - **Option B (Direct CLI script):**
     ```bash
     MYSQL_HOST=<host> MYSQL_USER=<user> MYSQL_PASSWORD=<pass> MYSQL_DATABASE=nancommunity \
     npm run migrate:mysql
     ```
3. **Switch Cloud Run to MySQL** by setting environment variables (use Secret Manager for `MYSQL_PASSWORD` on a billed project):
   - `DB_DRIVER=mysql`
   - `MYSQL_HOST` (or `MYSQL_SOCKET_PATH=/cloudsql/<INSTANCE_CONNECTION_NAME>`)
   - `MYSQL_USER`
   - `MYSQL_PASSWORD`
   - `MYSQL_DATABASE=nancommunity`

Zero frontend or API route changes are required.

---

## 6. Resume Development Anytime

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
npm prune --omit=dev
CLOUDSDK_CORE_INTERACTIVE_UX_STYLE=OFF gcloud alpha run deploy nancommunity \
  --project=global-theater-54flp --source . --no-build --base-image=nodejs22 \
  --run-upload --region=asia-east1 --allow-unauthenticated \
  --labels=managed-by=antigravity --max=1 --no-cpu-boost --quiet
```
