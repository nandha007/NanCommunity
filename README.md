# NanCommunity

**NanCommunity** is a modern, self-hosted customer community platform inspired by inSided (Gainsight Customer Communities). It brings together peer-to-peer **Q&A with accepted solutions**, **Product Ideas & roadmap voting**, a **Knowledge Base**, **gamification (points, ranks, badges)**, and **admin moderation**—built on TypeScript + Node.js with first-class **Firestore** and **MySQL** repository adapters.

## Features

- **Community Spaces & Feed:** Organize conversations into customizable spaces (*Announcements*, *Q&A & Support*, *Product Ideas*, *Tips & Best Practices*, *Knowledge Base*).
- **Q&A with Verified Solutions:** Mark accepted answers, filter unanswered vs. solved questions, and reward problem solvers with reputation points.
- **Product Ideation & Roadmap:** Submit feature requests, 1-click upvoting, and staff-managed roadmap stages (*Submitted → Under Review → Planned → In Progress → Shipped → Declined*).
- **Knowledge Base:** Publish self-service guides with read-time indicators and instant search (`/` shortcut).
- **Gamification & Leaderboard:** Automatic point scoring, progressive ranks (*Newcomer → Explorer → Contributor → Champion → Legend*), and earned badges.
- **Authentication & RBAC:** Google Sign-In via Firebase Auth; first signed-in user automatically bootstraps as **Admin**, with role management for **Member / Moderator / Admin**.
- **Database Portability (Firestore → MySQL):** Clean `CommunityRepository` abstraction with both `FirestoreRepository` (active by default) and `MySqlRepository` (`DB_DRIVER=mysql`), plus in-app **SQL / JSON data export** and a standalone migration script.

## Tech Stack

- **Language:** TypeScript (end-to-end across frontend and backend)
- **Frontend:** React 19, Vite, Vanilla CSS
- **Backend:** Node.js + Express (`server/index.ts`)
- **Auth:** Firebase Authentication (Google Sign-In + Admin SDK token verification)
- **Database:** Firestore Enterprise (`nancommunity-db`) with drop-in Cloud SQL for MySQL 8.0 support (`db/mysql/schema.sql`, `server/repositories/MySqlRepository.ts`)
- **Hosting:** Google Cloud Run

## Local Development

```bash
npm install
npm run build
npm start
# Open http://localhost:8080
```

## Migrating to MySQL (Cloud SQL or Self-Hosted)

See [`PROJECT_SUMMARY.md`](./PROJECT_SUMMARY.md) for full architecture notes, live environment details, and step-by-step instructions to migrate from Firestore to Cloud SQL for MySQL using either the in-app **Admin → Export SQL** tool or `npm run migrate:mysql`.
