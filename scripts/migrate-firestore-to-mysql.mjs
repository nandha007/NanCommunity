#!/usr/bin/env node
/**
 * One-command Firestore -> MySQL migration script for NanCommunity.
 *
 * Usage:
 *   MYSQL_HOST=127.0.0.1 MYSQL_USER=root MYSQL_PASSWORD=... MYSQL_DATABASE=nancommunity \
 *   node scripts/migrate-firestore-to-mysql.mjs
 */
import fs from 'fs';
import path from 'path';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import mysql from 'mysql2/promise';

const config = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8')
);

const app = initializeApp({ projectId: config.projectId });
const db = getFirestore(app, config.firestoreDatabaseId);

const pool = mysql.createPool({
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  socketPath: process.env.MYSQL_SOCKET_PATH || undefined,
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD || '',
  database: process.env.MYSQL_DATABASE || 'nancommunity',
  multipleStatements: true,
  timezone: 'Z',
});

async function migrate() {
  console.log(`[Migrate] Reading Firestore database "${config.firestoreDatabaseId}"...`);
  const schema = fs.readFileSync(path.resolve(process.cwd(), 'db/mysql/schema.sql'), 'utf8');
  await pool.query(schema);

  const [
    usersSnap,
    catsSnap,
    postsSnap,
    repliesSnap,
    votesSnap,
    bookmarksSnap,
    notificationsSnap,
    subscriptionsSnap,
    settingsSnap,
  ] = await Promise.all([
    db.collection('users').get(),
    db.collection('categories').get(),
    db.collection('posts').get(),
    db.collection('replies').get(),
    db.collection('votes').get(),
    db.collection('bookmarks').get(),
    db.collection('notifications').get(),
    db.collection('subscriptions').get(),
    db.collection('settings').get(),
  ]);

  await pool.query('SET FOREIGN_KEY_CHECKS = 0');

  for (const d of usersSnap.docs) {
    const u = d.data();
    await pool.execute(
      `INSERT INTO users (uid, display_name, email, photo_url, bio, company, role, points, rank_title, badges, post_count, reply_count, solution_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE display_name=VALUES(display_name), points=VALUES(points), rank_title=VALUES(rank_title), role=VALUES(role)`,
      [
        u.uid, u.displayName, u.email || '', u.photoURL || '', u.bio || '', u.company || '',
        u.role || 'member', u.points || 0, u.rank || 'Newcomer', JSON.stringify(u.badges || []),
        u.postCount || 0, u.replyCount || 0, u.solutionCount || 0,
        new Date(u.createdAt), new Date(u.updatedAt),
      ]
    );
  }

  for (const d of catsSnap.docs) {
    const c = d.data();
    await pool.execute(
      `INSERT INTO categories (id, name, description, icon, accent_color, default_post_type, sort_order, post_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name=VALUES(name), description=VALUES(description), post_count=VALUES(post_count)`,
      [
        c.id, c.name, c.description, c.icon || 'message-square', c.accentColor || '#1D4ED8',
        c.defaultPostType || 'discussion', c.sortOrder || 0, c.postCount || 0, new Date(c.createdAt),
      ]
    );
  }

  for (const d of postsSnap.docs) {
    const p = d.data();
    await pool.execute(
      `INSERT INTO posts (id, type, category_id, title, body, tags, author_id, author_name, author_avatar, author_rank, status, idea_status, accepted_reply_id, upvote_count, reply_count, view_count, is_pinned, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE title=VALUES(title), body=VALUES(body), status=VALUES(status), idea_status=VALUES(idea_status), upvote_count=VALUES(upvote_count)`,
      [
        p.id, p.type, p.categoryId, p.title, p.body, JSON.stringify(p.tags || []),
        p.authorId, p.authorName, p.authorAvatar || '', p.authorRank || 'Newcomer',
        p.status || 'open', p.ideaStatus || '', p.acceptedReplyId || null,
        p.upvoteCount || 0, p.replyCount || 0, p.viewCount || 0, p.isPinned ? 1 : 0,
        new Date(p.createdAt), new Date(p.updatedAt),
      ]
    );
  }

  for (const d of repliesSnap.docs) {
    const r = d.data();
    await pool.execute(
      `INSERT INTO replies (id, post_id, author_id, author_name, author_avatar, author_rank, body, is_accepted, upvote_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE body=VALUES(body), is_accepted=VALUES(is_accepted), upvote_count=VALUES(upvote_count)`,
      [
        r.id, r.postId, r.authorId, r.authorName, r.authorAvatar || '', r.authorRank || 'Newcomer',
        r.body, r.isAccepted ? 1 : 0, r.upvoteCount || 0, new Date(r.createdAt), new Date(r.updatedAt),
      ]
    );
  }

  for (const d of votesSnap.docs) {
    const v = d.data();
    await pool.execute(
      `INSERT IGNORE INTO votes (id, target_type, target_id, user_id, created_at) VALUES (?, ?, ?, ?, ?)`,
      [v.id, v.targetType, v.targetId, v.userId, new Date(v.createdAt)]
    );
  }

  for (const d of bookmarksSnap.docs) {
    const b = d.data();
    await pool.execute(
      `INSERT IGNORE INTO bookmarks (id, user_id, post_id, created_at) VALUES (?, ?, ?, ?)`,
      [b.id, b.userId, b.postId, new Date(b.createdAt)]
    );
  }

  for (const d of notificationsSnap.docs) {
    const n = d.data();
    await pool.execute(
      `INSERT INTO notifications (id, user_id, type, title, message, post_id, actor_name, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE is_read=VALUES(is_read)`,
      [
        n.id || d.id,
        n.userId,
        n.type || 'reply',
        n.title || '',
        n.message || '',
        n.postId || '',
        n.actorName || '',
        n.isRead ? 1 : 0,
        new Date(n.createdAt || Date.now()),
      ]
    );
  }

  for (const d of subscriptionsSnap.docs) {
    const s = d.data();
    await pool.execute(
      `INSERT INTO subscriptions (id, user_id, category_id, digest_frequency, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE digest_frequency=VALUES(digest_frequency)`,
      [
        s.id || d.id,
        s.userId,
        s.categoryId,
        s.digestFrequency === 'weekly' ? 'weekly' : 'instant',
        new Date(s.createdAt || Date.now()),
      ]
    );
  }

  for (const d of settingsSnap.docs) {
    const cfg = d.data();
    await pool.execute(
      `INSERT INTO settings (id, community_name, tagline, brand_color, announcement_banner, webhook_url, webhook_events, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         community_name=VALUES(community_name),
         tagline=VALUES(tagline),
         brand_color=VALUES(brand_color),
         announcement_banner=VALUES(announcement_banner),
         webhook_url=VALUES(webhook_url),
         webhook_events=VALUES(webhook_events),
         updated_at=VALUES(updated_at)`,
      [
        cfg.id || d.id || 'default',
        cfg.communityName || 'NanCommunity',
        cfg.tagline || '',
        cfg.brandColor || '#1D4ED8',
        cfg.announcementBanner || '',
        cfg.webhookUrl || '',
        JSON.stringify(Array.isArray(cfg.webhookEvents) ? cfg.webhookEvents : []),
        new Date(cfg.updatedAt || Date.now()),
      ]
    );
  }

  await pool.query('SET FOREIGN_KEY_CHECKS = 1');
  console.log(
    `[Migrate] Done! Migrated ${usersSnap.size} users, ${catsSnap.size} categories, ${postsSnap.size} posts, ${repliesSnap.size} replies, ${votesSnap.size} votes, ${bookmarksSnap.size} bookmarks, ${notificationsSnap.size} notifications, ${subscriptionsSnap.size} subscriptions, ${settingsSnap.size} settings.`
  );
  await pool.end();
}

migrate().catch((err) => {
  console.error('[Migrate] Failed:', err);
  process.exit(1);
});
