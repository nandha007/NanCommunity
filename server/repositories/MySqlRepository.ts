import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import mysql, { Pool, RowDataPacket } from 'mysql2/promise';
import {
  Bookmark,
  Category,
  CommunityAnalytics,
  CommunityExport,
  CommunitySettings,
  computeBadges,
  computeRank,
  Notification,
  Post,
  PostFilters,
  Reply,
  SpaceSubscription,
  User,
  UserRole,
  Vote,
  VoteTargetType,
} from '../types';
import { SEED_CATEGORIES, SEED_POSTS, SEED_REPLIES, SEED_USERS } from '../seedData';
import {
  CommunityRepository,
  computeCommunityAnalytics,
  CreateCategoryInput,
  CreatePostInput,
  CreateReplyInput,
  DEFAULT_COMMUNITY_SETTINGS,
  UpdatePostInput,
} from './CommunityRepository';

const genId = () => crypto.randomBytes(8).toString('hex');

const toIso = (val: unknown): string => {
  if (val instanceof Date) return val.toISOString();
  return String(val || new Date().toISOString());
};

const toMysqlDate = (iso: string): Date => new Date(iso);

const parseJsonArray = (val: unknown): string[] => {
  if (Array.isArray(val)) return val.map(String);
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
};

const mapUser = (r: RowDataPacket): User => ({
  uid: r.uid,
  displayName: r.display_name,
  email: r.email || '',
  photoURL: r.photo_url || '',
  bio: r.bio || '',
  company: r.company || '',
  role: r.role,
  points: Number(r.points || 0),
  rank: r.rank_title || 'Newcomer',
  badges: parseJsonArray(r.badges),
  postCount: Number(r.post_count || 0),
  replyCount: Number(r.reply_count || 0),
  solutionCount: Number(r.solution_count || 0),
  createdAt: toIso(r.created_at),
  updatedAt: toIso(r.updated_at),
});

const mapCategory = (r: RowDataPacket): Category => ({
  id: r.id,
  name: r.name,
  description: r.description,
  icon: r.icon,
  accentColor: r.accent_color,
  defaultPostType: r.default_post_type,
  sortOrder: Number(r.sort_order || 0),
  postCount: Number(r.post_count || 0),
  createdAt: toIso(r.created_at),
});

const mapPost = (r: RowDataPacket): Post => ({
  id: r.id,
  type: r.type,
  categoryId: r.category_id,
  title: r.title,
  body: r.body,
  tags: parseJsonArray(r.tags),
  authorId: r.author_id,
  authorName: r.author_name,
  authorAvatar: r.author_avatar || '',
  authorRank: r.author_rank || 'Newcomer',
  status: r.status,
  ideaStatus: r.idea_status || '',
  acceptedReplyId: r.accepted_reply_id || '',
  upvoteCount: Number(r.upvote_count || 0),
  replyCount: Number(r.reply_count || 0),
  viewCount: Number(r.view_count || 0),
  isPinned: Boolean(r.is_pinned),
  createdAt: toIso(r.created_at),
  updatedAt: toIso(r.updated_at),
});

const mapReply = (r: RowDataPacket): Reply => ({
  id: r.id,
  postId: r.post_id,
  authorId: r.author_id,
  authorName: r.author_name,
  authorAvatar: r.author_avatar || '',
  authorRank: r.author_rank || 'Newcomer',
  body: r.body,
  isAccepted: Boolean(r.is_accepted),
  upvoteCount: Number(r.upvote_count || 0),
  createdAt: toIso(r.created_at),
  updatedAt: toIso(r.updated_at),
});

const mapNotification = (r: RowDataPacket): Notification => ({
  id: r.id,
  userId: r.user_id,
  type: r.type,
  title: r.title,
  message: r.message,
  postId: r.post_id || '',
  actorName: r.actor_name || '',
  isRead: Boolean(r.is_read),
  createdAt: toIso(r.created_at),
});

const mapSubscription = (r: RowDataPacket): SpaceSubscription => ({
  id: r.id,
  userId: r.user_id,
  categoryId: r.category_id,
  digestFrequency: r.digest_frequency === 'weekly' ? 'weekly' : 'instant',
  createdAt: toIso(r.created_at),
});

const mapSettings = (r: RowDataPacket): CommunitySettings => ({
  id: r.id || 'default',
  communityName: r.community_name || DEFAULT_COMMUNITY_SETTINGS.communityName,
  tagline: r.tagline ?? DEFAULT_COMMUNITY_SETTINGS.tagline,
  brandColor: r.brand_color || DEFAULT_COMMUNITY_SETTINGS.brandColor,
  announcementBanner: r.announcement_banner || '',
  webhookUrl: r.webhook_url || '',
  webhookEvents: parseJsonArray(r.webhook_events),
  updatedAt: toIso(r.updated_at),
});

/**
 * Cloud SQL for MySQL 8.0 / standard MySQL repository implementation.
 * Activate by setting DB_DRIVER=mysql and MYSQL_* environment variables.
 */
export class MySqlRepository implements CommunityRepository {
  readonly driver = 'mysql' as const;
  private readonly pool: Pool;
  private initialized = false;

  constructor() {
    this.pool = mysql.createPool({
      host: process.env.MYSQL_HOST || '127.0.0.1',
      port: Number(process.env.MYSQL_PORT || 3306),
      socketPath: process.env.MYSQL_SOCKET_PATH || undefined,
      user: process.env.MYSQL_USER || 'root',
      password: process.env.MYSQL_PASSWORD || '',
      database: process.env.MYSQL_DATABASE || 'nancommunity',
      waitForConnections: true,
      connectionLimit: 10,
      multipleStatements: true,
      timezone: 'Z',
    });
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    const schemaPath = path.resolve(process.cwd(), 'db/mysql/schema.sql');
    if (fs.existsSync(schemaPath)) {
      const ddl = fs.readFileSync(schemaPath, 'utf8');
      await this.pool.query(ddl);
    }

    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT COUNT(*) AS cnt FROM categories');
    if (Number(rows[0]?.cnt || 0) === 0) {
      for (const u of SEED_USERS) {
        await this.pool.execute(
          `INSERT IGNORE INTO users (uid, display_name, email, photo_url, bio, company, role, points, rank_title, badges, post_count, reply_count, solution_count, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            u.uid, u.displayName, u.email, u.photoURL, u.bio, u.company, u.role,
            u.points, u.rank, JSON.stringify(u.badges), u.postCount, u.replyCount,
            u.solutionCount, toMysqlDate(u.createdAt), toMysqlDate(u.updatedAt),
          ]
        );
      }
      for (const c of SEED_CATEGORIES) {
        await this.pool.execute(
          `INSERT IGNORE INTO categories (id, name, description, icon, accent_color, default_post_type, sort_order, post_count, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            c.id, c.name, c.description, c.icon, c.accentColor,
            c.defaultPostType, c.sortOrder, c.postCount, toMysqlDate(c.createdAt),
          ]
        );
      }
      for (const p of SEED_POSTS) {
        await this.pool.execute(
          `INSERT IGNORE INTO posts (id, type, category_id, title, body, tags, author_id, author_name, author_avatar, author_rank, status, idea_status, accepted_reply_id, upvote_count, reply_count, view_count, is_pinned, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            p.id, p.type, p.categoryId, p.title, p.body, JSON.stringify(p.tags),
            p.authorId, p.authorName, p.authorAvatar, p.authorRank, p.status,
            p.ideaStatus, p.acceptedReplyId || null, p.upvoteCount, p.replyCount,
            p.viewCount, p.isPinned ? 1 : 0, toMysqlDate(p.createdAt), toMysqlDate(p.updatedAt),
          ]
        );
      }
      for (const r of SEED_REPLIES) {
        await this.pool.execute(
          `INSERT IGNORE INTO replies (id, post_id, author_id, author_name, author_avatar, author_rank, body, is_accepted, upvote_count, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            r.id, r.postId, r.authorId, r.authorName, r.authorAvatar, r.authorRank,
            r.body, r.isAccepted ? 1 : 0, r.upvoteCount, toMysqlDate(r.createdAt), toMysqlDate(r.updatedAt),
          ]
        );
      }
    }
    this.initialized = true;
  }

  private async adjustUserStats(
    uid: string,
    delta: { points?: number; postCount?: number; replyCount?: number; solutionCount?: number }
  ): Promise<void> {
    const user = await this.getUserById(uid);
    if (!user) return;
    const points = Math.max(0, user.points + (delta.points || 0));
    const postCount = Math.max(0, user.postCount + (delta.postCount || 0));
    const replyCount = Math.max(0, user.replyCount + (delta.replyCount || 0));
    const solutionCount = Math.max(0, user.solutionCount + (delta.solutionCount || 0));
    const rank = computeRank(points);
    const badges = computeBadges({ role: user.role, postCount, replyCount, solutionCount, points, badges: user.badges });
    await this.pool.execute(
      `UPDATE users SET points = ?, post_count = ?, reply_count = ?, solution_count = ?, rank_title = ?, badges = ?, updated_at = ? WHERE uid = ?`,
      [points, postCount, replyCount, solutionCount, rank, JSON.stringify(badges), new Date(), uid]
    );
  }

  async getOrCreateUser(input: { uid: string; displayName: string; email: string; photoURL: string }): Promise<User> {
    const existing = await this.getUserById(input.uid);
    if (existing) return existing;

    const [admins] = await this.pool.query<RowDataPacket[]>(`SELECT uid FROM users WHERE role = 'admin' LIMIT 1`);
    const role: UserRole = admins.length === 0 ? 'admin' : 'member';
    const now = new Date();
    const user: User = {
      uid: input.uid,
      displayName: (input.displayName || input.email.split('@')[0] || 'Community Member').slice(0, 80),
      email: input.email || '',
      photoURL: input.photoURL || '',
      bio: '',
      company: '',
      role,
      points: 10,
      rank: computeRank(10),
      badges: computeBadges({ role, postCount: 0, replyCount: 0, solutionCount: 0, points: 10 }),
      postCount: 0,
      replyCount: 0,
      solutionCount: 0,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    await this.pool.execute(
      `INSERT INTO users (uid, display_name, email, photo_url, bio, company, role, points, rank_title, badges, post_count, reply_count, solution_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)`,
      [user.uid, user.displayName, user.email, user.photoURL, '', '', role, 10, user.rank, JSON.stringify(user.badges), now, now]
    );
    return user;
  }

  async getUserById(uid: string): Promise<User | null> {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM users WHERE uid = ?', [uid]);
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async listUsers(): Promise<User[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM users ORDER BY points DESC, display_name ASC');
    return rows.map(mapUser);
  }

  async updateUserProfile(uid: string, patch: { displayName?: string; bio?: string; company?: string }): Promise<User | null> {
    const existing = await this.getUserById(uid);
    if (!existing) return null;
    const displayName = patch.displayName !== undefined ? patch.displayName.trim().slice(0, 80) : existing.displayName;
    const bio = patch.bio !== undefined ? patch.bio.trim().slice(0, 300) : existing.bio;
    const company = patch.company !== undefined ? patch.company.trim().slice(0, 100) : existing.company;
    await this.pool.execute(
      'UPDATE users SET display_name = ?, bio = ?, company = ?, updated_at = ? WHERE uid = ?',
      [displayName, bio, company, new Date(), uid]
    );
    return this.getUserById(uid);
  }

  async updateUserRole(uid: string, role: UserRole): Promise<User | null> {
    const existing = await this.getUserById(uid);
    if (!existing) return null;
    const badges = computeBadges({ ...existing, role });
    await this.pool.execute(
      'UPDATE users SET role = ?, badges = ?, updated_at = ? WHERE uid = ?',
      [role, JSON.stringify(badges), new Date(), uid]
    );
    return this.getUserById(uid);
  }

  async listCategories(): Promise<Category[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM categories ORDER BY sort_order ASC, name ASC');
    return rows.map(mapCategory);
  }

  async createCategory(input: CreateCategoryInput): Promise<Category> {
    const [maxRows] = await this.pool.query<RowDataPacket[]>('SELECT COALESCE(MAX(sort_order), 0) AS max_sort FROM categories');
    const sortOrder = Number(maxRows[0]?.max_sort || 0) + 1;
    const now = new Date();
    const cat: Category = {
      id: input.id,
      name: input.name.trim().slice(0, 80),
      description: input.description.trim().slice(0, 240),
      icon: input.icon || 'message-square',
      accentColor: input.accentColor || '#1D4ED8',
      defaultPostType: input.defaultPostType,
      sortOrder,
      postCount: 0,
      createdAt: now.toISOString(),
    };
    await this.pool.execute(
      `INSERT INTO categories (id, name, description, icon, accent_color, default_post_type, sort_order, post_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      [cat.id, cat.name, cat.description, cat.icon, cat.accentColor, cat.defaultPostType, cat.sortOrder, now]
    );
    return cat;
  }

  async listPosts(filters: PostFilters = {}): Promise<Post[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filters.type) { clauses.push('type = ?'); params.push(filters.type); }
    if (filters.categoryId) { clauses.push('category_id = ?'); params.push(filters.categoryId); }
    if (filters.authorId) { clauses.push('author_id = ?'); params.push(filters.authorId); }
    if (filters.status === 'unanswered') {
      clauses.push(`type = 'question' AND status <> 'solved'`);
    } else if (filters.status) {
      clauses.push('status = ?');
      params.push(filters.status);
    }
    if (filters.ideaStatus) { clauses.push('idea_status = ?'); params.push(filters.ideaStatus); }
    if (filters.search && filters.search.trim()) {
      const like = `%${filters.search.trim()}%`;
      clauses.push('(title LIKE ? OR body LIKE ? OR author_name LIKE ?)');
      params.push(like, like, like);
    }
    if (filters.bookmarkedPostIds) {
      if (filters.bookmarkedPostIds.length === 0) return [];
      clauses.push(`id IN (${filters.bookmarkedPostIds.map(() => '?').join(',')})`);
      params.push(...filters.bookmarkedPostIds);
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const order =
      filters.sort === 'top'
        ? 'ORDER BY is_pinned DESC, upvote_count DESC, created_at DESC'
        : filters.sort === 'active'
        ? 'ORDER BY is_pinned DESC, updated_at DESC'
        : 'ORDER BY is_pinned DESC, created_at DESC';

    const [rows] = await this.pool.query<RowDataPacket[]>(`SELECT * FROM posts ${where} ${order}`, params);
    return rows.map(mapPost);
  }

  async getPostById(id: string): Promise<Post | null> {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM posts WHERE id = ?', [id]);
    return rows[0] ? mapPost(rows[0]) : null;
  }

  async createPost(input: CreatePostInput): Promise<Post> {
    const id = `post_${genId()}`;
    const now = new Date();
    const tags = input.tags
      .map((t) => t.trim().toLowerCase().replace(/[^a-z0-9-]/g, ''))
      .filter(Boolean)
      .slice(0, 5);
    const ideaStatus = input.type === 'idea' ? 'submitted' : '';

    await this.pool.execute(
      `INSERT INTO posts (id, type, category_id, title, body, tags, author_id, author_name, author_avatar, author_rank, status, idea_status, accepted_reply_id, upvote_count, reply_count, view_count, is_pinned, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, NULL, 1, 0, 1, 0, ?, ?)`,
      [
        id, input.type, input.categoryId, input.title.trim().slice(0, 160),
        input.body.trim().slice(0, 12000), JSON.stringify(tags), input.author.uid,
        input.author.displayName, input.author.photoURL || '', input.author.rank,
        ideaStatus, now, now,
      ]
    );
    await this.pool.execute(
      `INSERT IGNORE INTO votes (id, target_type, target_id, user_id, created_at) VALUES (?, 'post', ?, ?, ?)`,
      [`post_${id}_${input.author.uid}`, id, input.author.uid, now]
    );
    await this.pool.execute('UPDATE categories SET post_count = post_count + 1 WHERE id = ?', [input.categoryId]);
    await this.adjustUserStats(input.author.uid, { points: 10, postCount: 1 });
    return (await this.getPostById(id))!;
  }

  async updatePost(id: string, patch: UpdatePostInput): Promise<Post | null> {
    const existing = await this.getPostById(id);
    if (!existing) return null;
    const title = patch.title !== undefined ? patch.title.trim().slice(0, 160) : existing.title;
    const body = patch.body !== undefined ? patch.body.trim().slice(0, 12000) : existing.body;
    const tags = patch.tags !== undefined ? patch.tags.slice(0, 5) : existing.tags;
    const categoryId = patch.categoryId ?? existing.categoryId;
    const status = patch.status ?? existing.status;
    const ideaStatus = patch.ideaStatus ?? existing.ideaStatus;
    const isPinned = patch.isPinned ?? existing.isPinned;

    await this.pool.execute(
      `UPDATE posts SET title = ?, body = ?, tags = ?, category_id = ?, status = ?, idea_status = ?, is_pinned = ?, updated_at = ? WHERE id = ?`,
      [title, body, JSON.stringify(tags), categoryId, status, ideaStatus, isPinned ? 1 : 0, new Date(), id]
    );
    return this.getPostById(id);
  }

  async deletePost(id: string): Promise<boolean> {
    const post = await this.getPostById(id);
    if (!post) return false;
    await this.pool.execute('DELETE FROM posts WHERE id = ?', [id]);
    await this.pool.execute('UPDATE categories SET post_count = GREATEST(0, post_count - 1) WHERE id = ?', [post.categoryId]);
    await this.adjustUserStats(post.authorId, { postCount: -1 });
    return true;
  }

  async incrementPostViews(id: string): Promise<void> {
    await this.pool.execute('UPDATE posts SET view_count = view_count + 1 WHERE id = ?', [id]);
  }

  async listRepliesByPost(postId: string): Promise<Reply[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      'SELECT * FROM replies WHERE post_id = ? ORDER BY is_accepted DESC, created_at ASC',
      [postId]
    );
    return rows.map(mapReply);
  }

  async getReplyById(id: string): Promise<Reply | null> {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT * FROM replies WHERE id = ?', [id]);
    return rows[0] ? mapReply(rows[0]) : null;
  }

  async createReply(input: CreateReplyInput): Promise<Reply> {
    const id = `reply_${genId()}`;
    const now = new Date();
    await this.pool.execute(
      `INSERT INTO replies (id, post_id, author_id, author_name, author_avatar, author_rank, body, is_accepted, upvote_count, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`,
      [id, input.postId, input.author.uid, input.author.displayName, input.author.photoURL || '', input.author.rank, input.body.trim().slice(0, 8000), now, now]
    );
    await this.pool.execute('UPDATE posts SET reply_count = reply_count + 1, updated_at = ? WHERE id = ?', [now, input.postId]);
    await this.adjustUserStats(input.author.uid, { points: 5, replyCount: 1 });
    return (await this.getReplyById(id))!;
  }

  async deleteReply(id: string): Promise<boolean> {
    const reply = await this.getReplyById(id);
    if (!reply) return false;
    await this.pool.execute('DELETE FROM replies WHERE id = ?', [id]);
    await this.pool.execute(
      `UPDATE posts SET reply_count = GREATEST(0, reply_count - 1), accepted_reply_id = IF(accepted_reply_id = ?, NULL, accepted_reply_id), status = IF(accepted_reply_id = ?, 'open', status) WHERE id = ?`,
      [id, id, reply.postId]
    );
    await this.adjustUserStats(reply.authorId, { replyCount: -1 });
    return true;
  }

  async setAcceptedReply(postId: string, replyId: string | null): Promise<Post | null> {
    const post = await this.getPostById(postId);
    if (!post) return null;
    const prevReplies = await this.listRepliesByPost(postId);
    const prevAccepted = prevReplies.find((r) => r.isAccepted);
    const nextAccepted = replyId ? prevReplies.find((r) => r.id === replyId) : null;

    await this.pool.execute('UPDATE replies SET is_accepted = 0 WHERE post_id = ?', [postId]);
    if (nextAccepted) {
      await this.pool.execute('UPDATE replies SET is_accepted = 1 WHERE id = ?', [nextAccepted.id]);
    }
    await this.pool.execute(
      'UPDATE posts SET accepted_reply_id = ?, status = ?, updated_at = ? WHERE id = ?',
      [nextAccepted ? nextAccepted.id : null, nextAccepted ? 'solved' : 'open', new Date(), postId]
    );

    if (prevAccepted && prevAccepted.id !== nextAccepted?.id) {
      await this.adjustUserStats(prevAccepted.authorId, { points: -25, solutionCount: -1 });
    }
    if (nextAccepted && nextAccepted.id !== prevAccepted?.id) {
      await this.adjustUserStats(nextAccepted.authorId, { points: 25, solutionCount: 1 });
    }
    return this.getPostById(postId);
  }

  async toggleVote(
    targetType: VoteTargetType,
    targetId: string,
    userId: string
  ): Promise<{ voted: boolean; upvoteCount: number }> {
    const voteId = `${targetType}_${targetId}_${userId}`;
    const table = targetType === 'post' ? 'posts' : 'replies';
    const [targetRows] = await this.pool.query<RowDataPacket[]>(`SELECT author_id, upvote_count FROM ${table} WHERE id = ?`, [targetId]);
    if (!targetRows[0]) throw new Error(`${targetType} not found`);

    const authorId = String(targetRows[0].author_id);
    const current = Number(targetRows[0].upvote_count || 0);
    const [voteRows] = await this.pool.query<RowDataPacket[]>('SELECT id FROM votes WHERE id = ?', [voteId]);

    if (voteRows.length > 0) {
      const next = Math.max(0, current - 1);
      await this.pool.execute('DELETE FROM votes WHERE id = ?', [voteId]);
      await this.pool.execute(`UPDATE ${table} SET upvote_count = ? WHERE id = ?`, [next, targetId]);
      if (authorId !== userId) await this.adjustUserStats(authorId, { points: -2 });
      return { voted: false, upvoteCount: next };
    } else {
      const next = current + 1;
      await this.pool.execute('INSERT INTO votes (id, target_type, target_id, user_id, created_at) VALUES (?, ?, ?, ?, ?)', [voteId, targetType, targetId, userId, new Date()]);
      await this.pool.execute(`UPDATE ${table} SET upvote_count = ? WHERE id = ?`, [next, targetId]);
      if (authorId !== userId) await this.adjustUserStats(authorId, { points: 2 });
      return { voted: true, upvoteCount: next };
    }
  }

  async getUserVotes(userId: string): Promise<string[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT target_type, target_id FROM votes WHERE user_id = ?', [userId]);
    return rows.map((r) => `${r.target_type}:${r.target_id}`);
  }

  async toggleBookmark(postId: string, userId: string): Promise<{ bookmarked: boolean }> {
    const id = `${userId}_${postId}`;
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT id FROM bookmarks WHERE id = ?', [id]);
    if (rows.length > 0) {
      await this.pool.execute('DELETE FROM bookmarks WHERE id = ?', [id]);
      return { bookmarked: false };
    }
    await this.pool.execute('INSERT INTO bookmarks (id, user_id, post_id, created_at) VALUES (?, ?, ?, ?)', [id, userId, postId, new Date()]);
    return { bookmarked: true };
  }

  async getUserBookmarks(userId: string): Promise<string[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>('SELECT post_id FROM bookmarks WHERE user_id = ?', [userId]);
    return rows.map((r) => String(r.post_id));
  }

  // Notifications
  async listNotifications(userId: string): Promise<Notification[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30',
      [userId]
    );
    return rows.map(mapNotification);
  }

  async createNotification(
    input: Omit<Notification, 'id' | 'isRead' | 'createdAt'>
  ): Promise<Notification> {
    const id = `notif_${genId()}`;
    const now = new Date();
    const notification: Notification = {
      id,
      userId: input.userId,
      type: input.type,
      title: input.title.trim().slice(0, 160),
      message: input.message.trim().slice(0, 300),
      postId: (input.postId || '').slice(0, 64),
      actorName: (input.actorName || '').trim().slice(0, 80),
      isRead: false,
      createdAt: now.toISOString(),
    };
    await this.pool.execute(
      `INSERT INTO notifications (id, user_id, type, title, message, post_id, actor_name, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      [
        notification.id,
        notification.userId,
        notification.type,
        notification.title,
        notification.message,
        notification.postId,
        notification.actorName,
        now,
      ]
    );
    return notification;
  }

  async markNotificationRead(id: string, userId: string): Promise<boolean> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      'SELECT id FROM notifications WHERE id = ? AND user_id = ?',
      [id, userId]
    );
    if (rows.length === 0) return false;
    await this.pool.execute(
      'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
      [id, userId]
    );
    return true;
  }

  async markAllNotificationsRead(userId: string): Promise<void> {
    await this.pool.execute(
      'UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0',
      [userId]
    );
  }

  // Space Subscriptions
  async toggleSpaceSubscription(
    categoryId: string,
    userId: string
  ): Promise<{ subscribed: boolean }> {
    const id = `${userId}_${categoryId}`;
    const [rows] = await this.pool.query<RowDataPacket[]>(
      'SELECT id FROM subscriptions WHERE id = ?',
      [id]
    );
    if (rows.length > 0) {
      await this.pool.execute('DELETE FROM subscriptions WHERE id = ?', [id]);
      return { subscribed: false };
    }
    await this.pool.execute(
      `INSERT INTO subscriptions (id, user_id, category_id, digest_frequency, created_at)
       VALUES (?, ?, ?, 'instant', ?)`,
      [id, userId, categoryId, new Date()]
    );
    return { subscribed: true };
  }

  async getUserSubscriptions(userId: string): Promise<string[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      'SELECT category_id FROM subscriptions WHERE user_id = ?',
      [userId]
    );
    return rows.map((r) => String(r.category_id));
  }

  async listCategorySubscribers(categoryId: string): Promise<string[]> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      'SELECT user_id FROM subscriptions WHERE category_id = ?',
      [categoryId]
    );
    return rows.map((r) => String(r.user_id));
  }

  // Community Settings
  async getSettings(): Promise<CommunitySettings> {
    const [rows] = await this.pool.query<RowDataPacket[]>(
      `SELECT * FROM settings WHERE id = 'default' LIMIT 1`
    );
    if (!rows[0]) {
      return {
        ...DEFAULT_COMMUNITY_SETTINGS,
        webhookEvents: [...DEFAULT_COMMUNITY_SETTINGS.webhookEvents],
        updatedAt: new Date().toISOString(),
      };
    }
    return mapSettings(rows[0]);
  }

  async updateSettings(
    patch: Partial<Omit<CommunitySettings, 'id' | 'updatedAt'>>
  ): Promise<CommunitySettings> {
    const current = await this.getSettings();
    const now = new Date();
    const next: CommunitySettings = {
      id: 'default',
      communityName:
        patch.communityName !== undefined && patch.communityName.trim()
          ? patch.communityName.trim().slice(0, 80)
          : current.communityName,
      tagline:
        patch.tagline !== undefined ? patch.tagline.trim().slice(0, 200) : current.tagline,
      brandColor:
        patch.brandColor !== undefined ? patch.brandColor.trim().slice(0, 16) : current.brandColor,
      announcementBanner:
        patch.announcementBanner !== undefined
          ? patch.announcementBanner.trim().slice(0, 240)
          : current.announcementBanner,
      webhookUrl:
        patch.webhookUrl !== undefined ? patch.webhookUrl.trim().slice(0, 500) : current.webhookUrl,
      webhookEvents:
        patch.webhookEvents !== undefined
          ? patch.webhookEvents.map((e) => String(e).trim()).filter(Boolean)
          : current.webhookEvents,
      updatedAt: now.toISOString(),
    };
    await this.pool.execute(
      `INSERT INTO settings (id, community_name, tagline, brand_color, announcement_banner, webhook_url, webhook_events, updated_at)
       VALUES ('default', ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         community_name = VALUES(community_name),
         tagline = VALUES(tagline),
         brand_color = VALUES(brand_color),
         announcement_banner = VALUES(announcement_banner),
         webhook_url = VALUES(webhook_url),
         webhook_events = VALUES(webhook_events),
         updated_at = VALUES(updated_at)`,
      [
        next.communityName,
        next.tagline,
        next.brandColor,
        next.announcementBanner,
        next.webhookUrl,
        JSON.stringify(next.webhookEvents),
        now,
      ]
    );
    return next;
  }

  // Analytics
  async getAnalytics(): Promise<CommunityAnalytics> {
    const [posts, categories, users] = await Promise.all([
      this.listPosts(),
      this.listCategories(),
      this.listUsers(),
    ]);
    return computeCommunityAnalytics(posts, categories, users);
  }

  async exportAllData(): Promise<CommunityExport> {
    const [
      users,
      categories,
      posts,
      [replyRows],
      [voteRows],
      [bookmarkRows],
      [notificationRows],
      [subscriptionRows],
      [settingsRows],
    ] = await Promise.all([
      this.listUsers(),
      this.listCategories(),
      this.listPosts(),
      this.pool.query<RowDataPacket[]>('SELECT * FROM replies'),
      this.pool.query<RowDataPacket[]>('SELECT * FROM votes'),
      this.pool.query<RowDataPacket[]>('SELECT * FROM bookmarks'),
      this.pool.query<RowDataPacket[]>('SELECT * FROM notifications'),
      this.pool.query<RowDataPacket[]>('SELECT * FROM subscriptions'),
      this.pool.query<RowDataPacket[]>('SELECT * FROM settings'),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      sourceDriver: 'mysql',
      schemaVersion: '2.0.0',
      users,
      categories,
      posts,
      replies: replyRows.map(mapReply),
      votes: voteRows.map((r): Vote => ({
        id: r.id,
        targetType: r.target_type,
        targetId: r.target_id,
        userId: r.user_id,
        createdAt: toIso(r.created_at),
      })),
      bookmarks: bookmarkRows.map((r): Bookmark => ({
        id: r.id,
        userId: r.user_id,
        postId: r.post_id,
        createdAt: toIso(r.created_at),
      })),
      notifications: notificationRows.map(mapNotification),
      subscriptions: subscriptionRows.map(mapSubscription),
      settings: settingsRows.map(mapSettings),
    };
  }
}
