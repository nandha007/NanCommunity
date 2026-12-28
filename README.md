# NanCommunity (v2.0)

**NanCommunity** is a modern, self-hosted customer community platform inspired by inSided (Gainsight Customer Communities). Live at **https://nancommunity.cloud.run**.

## Features

- **Spaces & Community Feed:** Customizable spaces (*Announcements*, *Q&A & Support*, *Product Ideas*, *Tips & Best Practices*, *Knowledge Base*) with **Follow / Following** space subscriptions.
- **Q&A with Verified Solutions & Escalation:** Unanswered/Solved filters, accepted solutions (+25 pts & `Problem Solver` badge), and staff **Escalate to Support** workflow.
- **Product Ideas & Roadmap:** 1-click upvoting and staff-managed lifecycle stages (*Submitted → Under Review → Planned → In Progress → Shipped → Declined*).
- **Rich Markdown Editor & Safe Renderer:** Write/Preview toolbar, headings, lists, blockquotes, safe links, and copyable fenced code blocks (pure React, zero `dangerouslySetInnerHTML`).
- **In-App Notifications:** Topbar notification bell alerting members on replies, accepted answers, idea roadmap updates, support escalations, and followed space topics.
- **Community Insights & Ticket-Deflection Analytics:** Live resolution rate, estimated deflected tickets, product idea pipeline, space breakdown, trending tags, top solvers, and unanswered SLA queue.
- **Live Brand Theming & Webhooks (Admin Panel):** Customize community name, tagline, brand color (live CSS variables), global announcement banner, and SSRF-protected HTTPS outgoing webhooks (Slack/Discord/Zapier).
- **Database Portability (Firestore → MySQL):** Clean `CommunityRepository` abstraction with both `FirestoreRepository` (active default) and `MySqlRepository` (`DB_DRIVER=mysql`), plus 1-click **Admin → Export SQL / JSON** and `npm run migrate:mysql`.

## Quick Start

```bash
npm install
npm run build
npm start
# Open http://localhost:8080
```

See [`PROJECT_SUMMARY.md`](./PROJECT_SUMMARY.md) for live cloud IDs, architecture details, Cloud Run deploy commands, and step-by-step MySQL migration instructions.
