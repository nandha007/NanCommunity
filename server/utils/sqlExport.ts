import fs from 'fs';
import path from 'path';
import { CommunityExport } from '../types';

function sqlStr(val: string | null | undefined): string {
  if (val === null || val === undefined) return 'NULL';
  return (
    "'" +
    String(val)
      .replace(/\\/g, '\\\\')
      .replace(/'/g, "\\'")
      .replace(/\r/g, '\\r')
      .replace(/\n/g, '\\n') +
    "'"
  );
}

function sqlDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'CURRENT_TIMESTAMP(3)';
  return sqlStr(d.toISOString().replace('T', ' ').replace('Z', ''));
}

export function generateMySqlDump(data: CommunityExport): string {
  const lines: string[] = [
    `-- NanCommunity SQL Export`,
    `-- Exported At: ${data.exportedAt}`,
    `-- Source Driver: ${data.sourceDriver}`,
    `-- Schema Version: ${data.schemaVersion}`,
    `SET FOREIGN_KEY_CHECKS = 0;`,
    '',
  ];

  const schemaPath = path.resolve(process.cwd(), 'db/mysql/schema.sql');
  if (fs.existsSync(schemaPath)) {
    lines.push(fs.readFileSync(schemaPath, 'utf8'), '');
  }

  for (const u of data.users) {
    lines.push(
      `INSERT INTO users (uid, display_name, email, photo_url, bio, company, role, points, rank_title, badges, post_count, reply_count, solution_count, created_at, updated_at) VALUES (${[
        sqlStr(u.uid),
        sqlStr(u.displayName),
        sqlStr(u.email),
        sqlStr(u.photoURL),
        sqlStr(u.bio),
        sqlStr(u.company),
        sqlStr(u.role),
        Number(u.points || 0),
        sqlStr(u.rank),
        sqlStr(JSON.stringify(u.badges || [])),
        Number(u.postCount || 0),
        Number(u.replyCount || 0),
        Number(u.solutionCount || 0),
        sqlDate(u.createdAt),
        sqlDate(u.updatedAt),
      ].join(', ')}) ON DUPLICATE KEY UPDATE display_name=VALUES(display_name), points=VALUES(points), rank_title=VALUES(rank_title), role=VALUES(role);`
    );
  }
  lines.push('');

  for (const c of data.categories) {
    lines.push(
      `INSERT INTO categories (id, name, description, icon, accent_color, default_post_type, sort_order, post_count, created_at) VALUES (${[
        sqlStr(c.id),
        sqlStr(c.name),
        sqlStr(c.description),
        sqlStr(c.icon),
        sqlStr(c.accentColor),
        sqlStr(c.defaultPostType),
        Number(c.sortOrder || 0),
        Number(c.postCount || 0),
        sqlDate(c.createdAt),
      ].join(', ')}) ON DUPLICATE KEY UPDATE name=VALUES(name), description=VALUES(description), post_count=VALUES(post_count);`
    );
  }
  lines.push('');

  for (const p of data.posts) {
    lines.push(
      `INSERT INTO posts (id, type, category_id, title, body, tags, author_id, author_name, author_avatar, author_rank, status, idea_status, accepted_reply_id, upvote_count, reply_count, view_count, is_pinned, created_at, updated_at) VALUES (${[
        sqlStr(p.id),
        sqlStr(p.type),
        sqlStr(p.categoryId),
        sqlStr(p.title),
        sqlStr(p.body),
        sqlStr(JSON.stringify(p.tags || [])),
        sqlStr(p.authorId),
        sqlStr(p.authorName),
        sqlStr(p.authorAvatar),
        sqlStr(p.authorRank),
        sqlStr(p.status),
        sqlStr(p.ideaStatus || ''),
        p.acceptedReplyId ? sqlStr(p.acceptedReplyId) : 'NULL',
        Number(p.upvoteCount || 0),
        Number(p.replyCount || 0),
        Number(p.viewCount || 0),
        p.isPinned ? 1 : 0,
        sqlDate(p.createdAt),
        sqlDate(p.updatedAt),
      ].join(', ')}) ON DUPLICATE KEY UPDATE title=VALUES(title), body=VALUES(body), status=VALUES(status), idea_status=VALUES(idea_status), upvote_count=VALUES(upvote_count);`
    );
  }
  lines.push('');

  for (const r of data.replies) {
    lines.push(
      `INSERT INTO replies (id, post_id, author_id, author_name, author_avatar, author_rank, body, is_accepted, upvote_count, created_at, updated_at) VALUES (${[
        sqlStr(r.id),
        sqlStr(r.postId),
        sqlStr(r.authorId),
        sqlStr(r.authorName),
        sqlStr(r.authorAvatar),
        sqlStr(r.authorRank),
        sqlStr(r.body),
        r.isAccepted ? 1 : 0,
        Number(r.upvoteCount || 0),
        sqlDate(r.createdAt),
        sqlDate(r.updatedAt),
      ].join(', ')}) ON DUPLICATE KEY UPDATE body=VALUES(body), is_accepted=VALUES(is_accepted), upvote_count=VALUES(upvote_count);`
    );
  }
  lines.push('');

  for (const v of data.votes) {
    lines.push(
      `INSERT IGNORE INTO votes (id, target_type, target_id, user_id, created_at) VALUES (${[
        sqlStr(v.id),
        sqlStr(v.targetType),
        sqlStr(v.targetId),
        sqlStr(v.userId),
        sqlDate(v.createdAt),
      ].join(', ')});`
    );
  }
  lines.push('');

  for (const b of data.bookmarks) {
    lines.push(
      `INSERT IGNORE INTO bookmarks (id, user_id, post_id, created_at) VALUES (${[
        sqlStr(b.id),
        sqlStr(b.userId),
        sqlStr(b.postId),
        sqlDate(b.createdAt),
      ].join(', ')});`
    );
  }
  lines.push('');

  for (const n of data.notifications || []) {
    lines.push(
      `INSERT INTO notifications (id, user_id, type, title, message, post_id, actor_name, is_read, created_at) VALUES (${[
        sqlStr(n.id),
        sqlStr(n.userId),
        sqlStr(n.type),
        sqlStr(n.title),
        sqlStr(n.message),
        sqlStr(n.postId || ''),
        sqlStr(n.actorName || ''),
        n.isRead ? 1 : 0,
        sqlDate(n.createdAt),
      ].join(', ')}) ON DUPLICATE KEY UPDATE is_read=VALUES(is_read);`
    );
  }
  lines.push('');

  for (const s of data.subscriptions || []) {
    lines.push(
      `INSERT INTO subscriptions (id, user_id, category_id, digest_frequency, created_at) VALUES (${[
        sqlStr(s.id),
        sqlStr(s.userId),
        sqlStr(s.categoryId),
        sqlStr(s.digestFrequency || 'instant'),
        sqlDate(s.createdAt),
      ].join(', ')}) ON DUPLICATE KEY UPDATE digest_frequency=VALUES(digest_frequency);`
    );
  }
  lines.push('');

  for (const cfg of data.settings || []) {
    lines.push(
      `INSERT INTO settings (id, community_name, tagline, brand_color, announcement_banner, webhook_url, webhook_events, updated_at) VALUES (${[
        sqlStr(cfg.id || 'default'),
        sqlStr(cfg.communityName || 'NanCommunity'),
        sqlStr(cfg.tagline || ''),
        sqlStr(cfg.brandColor || '#1D4ED8'),
        sqlStr(cfg.announcementBanner || ''),
        sqlStr(cfg.webhookUrl || ''),
        sqlStr(JSON.stringify(cfg.webhookEvents || [])),
        sqlDate(cfg.updatedAt),
      ].join(', ')}) ON DUPLICATE KEY UPDATE community_name=VALUES(community_name), tagline=VALUES(tagline), brand_color=VALUES(brand_color), announcement_banner=VALUES(announcement_banner), webhook_url=VALUES(webhook_url), webhook_events=VALUES(webhook_events), updated_at=VALUES(updated_at);`
    );
  }

  lines.push('', 'SET FOREIGN_KEY_CHECKS = 1;', '');
  return lines.join('\n');
}
