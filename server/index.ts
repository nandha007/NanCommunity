import fs from 'fs';
import path from 'path';
import express, { NextFunction, Request, Response } from 'express';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { createCommunityRepository } from './repositories/factory';
import {
  CommunitySettings,
  IdeaStatus,
  PostStatus,
  PostType,
  toPublicSettings,
  toPublicUser,
  User,
  UserRole,
  VoteTargetType,
} from './types';
import { generateMySqlDump } from './utils/sqlExport';
import { dispatchWebhook, isValidWebhookUrl } from './utils/webhook';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId: string;
}

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;

const adminApp =
  getApps().length > 0
    ? getApps()[0]
    : initializeApp({ projectId: firebaseConfig.projectId });

const adminAuth = getAuth(adminApp);
const firestoreDb = getFirestore(adminApp, firebaseConfig.firestoreDatabaseId);
const repo = createCommunityRepository(firestoreDb);

interface AuthedRequest extends Request<Record<string, string>> {
  currentUser?: User;
}

const VALID_POST_TYPES: PostType[] = ['question', 'discussion', 'idea', 'article'];
const VALID_POST_STATUSES: PostStatus[] = ['open', 'solved', 'closed'];
const VALID_IDEA_STATUSES: IdeaStatus[] = [
  '',
  'submitted',
  'under_review',
  'planned',
  'in_progress',
  'shipped',
  'declined',
];
const IDEA_STATUS_LABELS: Record<IdeaStatus, string> = {
  '': 'Unspecified',
  submitted: 'Submitted',
  under_review: 'Under Review',
  planned: 'Planned',
  in_progress: 'In Progress',
  shipped: 'Shipped',
  declined: 'Declined',
};
const VALID_ROLES: UserRole[] = ['member', 'moderator', 'admin'];
const VALID_WEBHOOK_EVENTS = ['new_question', 'new_idea', 'escalation'];
const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

async function resolveOptionalUser(req: AuthedRequest): Promise<User | null> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  if (!token) return null;
  const decoded = await adminAuth.verifyIdToken(token);
  return repo.getOrCreateUser({
    uid: decoded.uid,
    displayName: decoded.name || decoded.email?.split('@')[0] || 'Community Member',
    email: decoded.email || '',
    photoURL: decoded.picture || '',
  });
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await resolveOptionalUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required. Please sign in with Google.' });
      return;
    }
    req.currentUser = user;
    next();
  } catch (err) {
    console.error('Auth verification failed:', err);
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

const app = express();
app.use(express.json({ limit: '1mb' }));

// Ensure database is initialized & seeded once before handling API routes
let initPromise: Promise<void> | null = null;
app.use('/api', async (_req, res, next) => {
  try {
    if (!initPromise) {
      initPromise = repo.init().catch((err) => {
        initPromise = null;
        throw err;
      });
    }
    await initPromise;
    next();
  } catch (err) {
    console.error('Repository init error:', err);
    res.status(500).json({ error: 'Community data service temporarily unavailable.' });
  }
});

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', driver: repo.driver });
});

// Current authenticated member profile + votes + bookmarks + subscriptions
app.get('/api/me', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.currentUser!;
    const [votes, bookmarks, subscriptions] = await Promise.all([
      repo.getUserVotes(user.uid),
      repo.getUserBookmarks(user.uid),
      repo.getUserSubscriptions(user.uid),
    ]);
    res.json({ user, votes, bookmarks, subscriptions });
  } catch (err) {
    console.error('GET /api/me error:', err);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

app.patch('/api/me', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { displayName, bio, company } = req.body || {};
    if (displayName !== undefined && (typeof displayName !== 'string' || !displayName.trim())) {
      res.status(400).json({ error: 'Display name cannot be empty.' });
      return;
    }
    const updated = await repo.updateUserProfile(req.currentUser!.uid, {
      displayName: typeof displayName === 'string' ? displayName : undefined,
      bio: typeof bio === 'string' ? bio : undefined,
      company: typeof company === 'string' ? company : undefined,
    });
    res.json({ user: updated });
  } catch (err) {
    console.error('PATCH /api/me error:', err);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

// Categories
app.get('/api/categories', async (_req, res) => {
  try {
    const categories = await repo.listCategories();
    res.json({ categories });
  } catch (err) {
    console.error('GET /api/categories error:', err);
    res.status(500).json({ error: 'Failed to load categories.' });
  }
});

app.post('/api/categories', requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (req.currentUser!.role !== 'admin') {
      res.status(403).json({ error: 'Only admins can create spaces.' });
      return;
    }
    const { name, description, icon, accentColor, defaultPostType } = req.body || {};
    if (typeof name !== 'string' || !name.trim() || typeof description !== 'string' || !description.trim()) {
      res.status(400).json({ error: 'Name and description are required.' });
      return;
    }
    const slug = name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    if (!slug) {
      res.status(400).json({ error: 'Category name must contain letters or numbers.' });
      return;
    }
    const postType: PostType = VALID_POST_TYPES.includes(defaultPostType) ? defaultPostType : 'discussion';
    const category = await repo.createCategory({
      id: slug,
      name,
      description,
      icon: typeof icon === 'string' ? icon : 'message-square',
      accentColor: typeof accentColor === 'string' ? accentColor : '#1D4ED8',
      defaultPostType: postType,
    });
    res.status(201).json({ category });
  } catch (err) {
    console.error('POST /api/categories error:', err);
    res.status(500).json({ error: 'Failed to create space.' });
  }
});

// Posts
app.get('/api/posts', async (req: AuthedRequest, res) => {
  try {
    const type = typeof req.query.type === 'string' && VALID_POST_TYPES.includes(req.query.type as PostType)
      ? (req.query.type as PostType)
      : undefined;
    const categoryId = typeof req.query.categoryId === 'string' && req.query.categoryId ? req.query.categoryId : undefined;
    const status = typeof req.query.status === 'string' && req.query.status
      ? (req.query.status as PostStatus | 'unanswered')
      : undefined;
    const ideaStatus = typeof req.query.ideaStatus === 'string' && req.query.ideaStatus
      ? (req.query.ideaStatus as IdeaStatus)
      : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const sort =
      req.query.sort === 'top' || req.query.sort === 'active' || req.query.sort === 'latest'
        ? req.query.sort
        : 'latest';
    const authorId = typeof req.query.authorId === 'string' && req.query.authorId ? req.query.authorId : undefined;

    let bookmarkedPostIds: string[] | undefined;
    if (req.query.saved === 'true') {
      const user = await resolveOptionalUser(req).catch(() => null);
      if (!user) {
        res.json({ posts: [] });
        return;
      }
      bookmarkedPostIds = await repo.getUserBookmarks(user.uid);
    }

    const posts = await repo.listPosts({
      type,
      categoryId,
      status,
      ideaStatus,
      search,
      sort,
      authorId,
      bookmarkedPostIds,
    });
    res.json({ posts });
  } catch (err) {
    console.error('GET /api/posts error:', err);
    res.status(500).json({ error: 'Failed to load topics.' });
  }
});

app.get('/api/posts/:id', async (req, res) => {
  try {
    const post = await repo.getPostById(req.params.id);
    if (!post) {
      res.status(404).json({ error: 'Topic not found.' });
      return;
    }
    const replies = await repo.listRepliesByPost(post.id);
    // Increment views asynchronously without delaying response
    repo.incrementPostViews(post.id).catch(() => undefined);
    res.json({ post: { ...post, viewCount: post.viewCount + 1 }, replies });
  } catch (err) {
    console.error('GET /api/posts/:id error:', err);
    res.status(500).json({ error: 'Failed to load topic.' });
  }
});

app.post('/api/posts', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { type, categoryId, title, body, tags } = req.body || {};
    if (!VALID_POST_TYPES.includes(type)) {
      res.status(400).json({ error: 'Invalid topic type.' });
      return;
    }
    if (typeof categoryId !== 'string' || !categoryId.trim()) {
      res.status(400).json({ error: 'Please select a space.' });
      return;
    }
    if (typeof title !== 'string' || title.trim().length < 5) {
      res.status(400).json({ error: 'Title must be at least 5 characters.' });
      return;
    }
    if (typeof body !== 'string' || body.trim().length < 10) {
      res.status(400).json({ error: 'Details must be at least 10 characters.' });
      return;
    }
    const cleanTags = Array.isArray(tags) ? tags.filter((t): t is string => typeof t === 'string') : [];
    const author = req.currentUser!;
    const post = await repo.createPost({
      type,
      categoryId,
      title,
      body,
      tags: cleanTags,
      author,
    });

    // Notify subscribers of this space (excluding the author)
    try {
      const [subscribers, categories] = await Promise.all([
        repo.listCategorySubscribers(post.categoryId),
        repo.listCategories(),
      ]);
      const spaceName = categories.find((c) => c.id === post.categoryId)?.name || post.categoryId;
      const recipients = subscribers.filter((uid) => uid !== post.authorId);
      if (recipients.length > 0) {
        await Promise.allSettled(
          recipients.map((uid) =>
            repo.createNotification({
              userId: uid,
              type: 'space_post',
              title: `New topic in ${spaceName}`,
              message: `${author.displayName} posted "${post.title.slice(0, 100)}"`,
              postId: post.id,
              actorName: author.displayName,
            })
          )
        );
      }
    } catch (notifErr) {
      console.error('Failed to send space_post notifications:', notifErr);
    }

    // Trigger non-blocking webhook dispatch for new questions or ideas
    if (post.type === 'question' || post.type === 'idea') {
      const webhookEvent = post.type === 'question' ? 'new_question' : 'new_idea';
      repo
        .getSettings()
        .then((settings) =>
          dispatchWebhook(settings, webhookEvent, {
            postId: post.id,
            type: post.type,
            categoryId: post.categoryId,
            title: post.title,
            authorName: post.authorName,
            tags: post.tags,
            excerpt: post.body.slice(0, 240),
          })
        )
        .catch((err) => console.error('Non-blocking webhook dispatch error:', err));
    }

    res.status(201).json({ post });
  } catch (err) {
    console.error('POST /api/posts error:', err);
    res.status(500).json({ error: 'Failed to publish topic.' });
  }
});

app.patch('/api/posts/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const existing = await repo.getPostById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Topic not found.' });
      return;
    }
    const user = req.currentUser!;
    const isStaff = user.role === 'admin' || user.role === 'moderator';
    const isOwner = existing.authorId === user.uid;

    if (!isOwner && !isStaff) {
      res.status(403).json({ error: 'You do not have permission to edit this topic.' });
      return;
    }

    const { title, body, tags, categoryId, status, ideaStatus, isPinned } = req.body || {};
    const patch: Record<string, unknown> = {};

    if (typeof title === 'string' && title.trim().length >= 5) patch.title = title;
    if (typeof body === 'string' && body.trim().length >= 10) patch.body = body;
    if (Array.isArray(tags)) patch.tags = tags.filter((t): t is string => typeof t === 'string');
    if (typeof categoryId === 'string' && categoryId.trim()) patch.categoryId = categoryId;

    // Staff-only moderation fields
    if (isStaff) {
      if (typeof status === 'string' && VALID_POST_STATUSES.includes(status as PostStatus)) {
        patch.status = status;
      }
      if (typeof ideaStatus === 'string' && VALID_IDEA_STATUSES.includes(ideaStatus as IdeaStatus)) {
        patch.ideaStatus = ideaStatus;
      }
      if (typeof isPinned === 'boolean') {
        patch.isPinned = isPinned;
      }
    }

    const updated = await repo.updatePost(existing.id, patch);

    // Notify idea author when staff updates ideaStatus
    if (
      isStaff &&
      updated &&
      typeof patch.ideaStatus === 'string' &&
      patch.ideaStatus !== '' &&
      patch.ideaStatus !== existing.ideaStatus
    ) {
      const nextStatus = patch.ideaStatus as IdeaStatus;
      const statusLabel = IDEA_STATUS_LABELS[nextStatus] || nextStatus;
      await repo
        .createNotification({
          userId: existing.authorId,
          type: 'idea_status',
          title: `Idea moved to ${statusLabel}`,
          message: `${user.displayName} updated "${updated.title.slice(0, 100)}" to ${statusLabel}.`,
          postId: existing.id,
          actorName: user.displayName,
        })
        .catch((err) => console.error('Failed to create idea_status notification:', err));
    }

    res.json({ post: updated });
  } catch (err) {
    console.error('PATCH /api/posts/:id error:', err);
    res.status(500).json({ error: 'Failed to update topic.' });
  }
});

app.delete('/api/posts/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const existing = await repo.getPostById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Topic not found.' });
      return;
    }
    const user = req.currentUser!;
    const isStaff = user.role === 'admin' || user.role === 'moderator';
    if (existing.authorId !== user.uid && !isStaff) {
      res.status(403).json({ error: 'Only the author or a moderator can delete this topic.' });
      return;
    }
    await repo.deletePost(existing.id);
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/posts/:id error:', err);
    res.status(500).json({ error: 'Failed to delete topic.' });
  }
});

// Replies
app.post('/api/posts/:id/replies', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const post = await repo.getPostById(req.params.id);
    if (!post) {
      res.status(404).json({ error: 'Topic not found.' });
      return;
    }
    if (post.status === 'closed') {
      res.status(400).json({ error: 'This topic is closed for new replies.' });
      return;
    }
    const { body } = req.body || {};
    if (typeof body !== 'string' || body.trim().length < 2) {
      res.status(400).json({ error: 'Reply cannot be empty.' });
      return;
    }
    const author = req.currentUser!;
    const reply = await repo.createReply({
      postId: post.id,
      body,
      author,
    });

    // Notify post author if someone else replied
    if (reply.authorId !== post.authorId) {
      await repo
        .createNotification({
          userId: post.authorId,
          type: 'reply',
          title: 'New reply on your topic',
          message: `${author.displayName} replied to "${post.title.slice(0, 100)}"`,
          postId: post.id,
          actorName: author.displayName,
        })
        .catch((err) => console.error('Failed to create reply notification:', err));
    }

    res.status(201).json({ reply });
  } catch (err) {
    console.error('POST /api/posts/:id/replies error:', err);
    res.status(500).json({ error: 'Failed to publish reply.' });
  }
});

app.delete('/api/replies/:id', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const reply = await repo.getReplyById(req.params.id);
    if (!reply) {
      res.status(404).json({ error: 'Reply not found.' });
      return;
    }
    const user = req.currentUser!;
    const isStaff = user.role === 'admin' || user.role === 'moderator';
    if (reply.authorId !== user.uid && !isStaff) {
      res.status(403).json({ error: 'Only the author or a moderator can delete this reply.' });
      return;
    }
    await repo.deleteReply(reply.id);
    res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/replies/:id error:', err);
    res.status(500).json({ error: 'Failed to delete reply.' });
  }
});

// Accept / unaccept answer
app.post('/api/posts/:id/accept', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const post = await repo.getPostById(req.params.id);
    if (!post) {
      res.status(404).json({ error: 'Topic not found.' });
      return;
    }
    const user = req.currentUser!;
    const isStaff = user.role === 'admin' || user.role === 'moderator';
    if (post.authorId !== user.uid && !isStaff) {
      res.status(403).json({ error: 'Only the question author or a moderator can mark a solution.' });
      return;
    }
    const replyId = typeof req.body?.replyId === 'string' && req.body.replyId ? req.body.replyId : null;
    const updated = await repo.setAcceptedReply(post.id, replyId);
    const replies = await repo.listRepliesByPost(post.id);

    // Notify reply author when marked as accepted solution
    if (replyId && replyId !== post.acceptedReplyId) {
      const acceptedReply = replies.find((r) => r.id === replyId);
      if (acceptedReply) {
        await repo
          .createNotification({
            userId: acceptedReply.authorId,
            type: 'solution',
            title: 'Your answer was marked as the solution!',
            message: `${user.displayName} accepted your reply on "${post.title.slice(0, 100)}" (+25 pts).`,
            postId: post.id,
            actorName: user.displayName,
          })
          .catch((err) => console.error('Failed to create solution notification:', err));
      }
    }

    res.json({ post: updated, replies });
  } catch (err) {
    console.error('POST /api/posts/:id/accept error:', err);
    res.status(500).json({ error: 'Failed to update accepted answer.' });
  }
});

// Staff: escalate topic to Support / external ticket webhook
app.post('/api/posts/:id/escalate', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const user = req.currentUser!;
    const isStaff = user.role === 'admin' || user.role === 'moderator';
    if (!isStaff) {
      res.status(403).json({ error: 'Moderator or admin access required to escalate topics.' });
      return;
    }

    const post = await repo.getPostById(req.params.id);
    if (!post) {
      res.status(404).json({ error: 'Topic not found.' });
      return;
    }

    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 500) : '';
    const priority =
      typeof req.body?.priority === 'string' && req.body.priority.trim()
        ? req.body.priority.trim().slice(0, 32)
        : 'normal';

    const [replies, settings] = await Promise.all([
      repo.listRepliesByPost(post.id),
      repo.getSettings(),
    ]);

    const summaryLines = [
      `[Support Escalation] ${post.title}`,
      `Topic ID: ${post.id} | Type: ${post.type} | Space: ${post.categoryId} | Status: ${post.status}`,
      `Author: ${post.authorName} | Upvotes: ${post.upvoteCount} | Replies: ${replies.length} | Views: ${post.viewCount}`,
      `Escalated By: ${user.displayName} (${user.role}) | Priority: ${priority}`,
      ...(note ? [`Staff Note: ${note}`] : []),
      `Excerpt: ${post.body.slice(0, 280)}${post.body.length > 280 ? '...' : ''}`,
    ];
    const summary = summaryLines.join('\n');

    const webhookDispatched = await dispatchWebhook(settings, 'escalation', {
      postId: post.id,
      title: post.title,
      type: post.type,
      categoryId: post.categoryId,
      status: post.status,
      authorName: post.authorName,
      escalatedBy: user.displayName,
      priority,
      note,
      replyCount: replies.length,
      summary,
    });

    await repo
      .createNotification({
        userId: post.authorId,
        type: 'escalation',
        title: 'Your topic was escalated to Support',
        message: `${user.displayName} escalated "${post.title.slice(0, 100)}" to the support team.`,
        postId: post.id,
        actorName: user.displayName,
      })
      .catch((err) => console.error('Failed to create escalation notification:', err));

    res.json({ escalated: true, webhookDispatched, summary });
  } catch (err) {
    console.error('POST /api/posts/:id/escalate error:', err);
    res.status(500).json({ error: 'Failed to escalate topic.' });
  }
});

// Votes & Bookmarks
app.post('/api/votes', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { targetType, targetId } = req.body || {};
    if (targetType !== 'post' && targetType !== 'reply') {
      res.status(400).json({ error: 'Invalid vote target.' });
      return;
    }
    if (typeof targetId !== 'string' || !targetId) {
      res.status(400).json({ error: 'Missing targetId.' });
      return;
    }
    const result = await repo.toggleVote(targetType as VoteTargetType, targetId, req.currentUser!.uid);
    res.json(result);
  } catch (err) {
    console.error('POST /api/votes error:', err);
    res.status(500).json({ error: 'Failed to toggle vote.' });
  }
});

app.post('/api/bookmarks', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { postId } = req.body || {};
    if (typeof postId !== 'string' || !postId) {
      res.status(400).json({ error: 'Missing postId.' });
      return;
    }
    const result = await repo.toggleBookmark(postId, req.currentUser!.uid);
    res.json(result);
  } catch (err) {
    console.error('POST /api/bookmarks error:', err);
    res.status(500).json({ error: 'Failed to toggle bookmark.' });
  }
});

// Space Subscriptions
app.post('/api/subscriptions', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { categoryId } = req.body || {};
    if (typeof categoryId !== 'string' || !categoryId.trim()) {
      res.status(400).json({ error: 'Missing categoryId.' });
      return;
    }
    const result = await repo.toggleSpaceSubscription(categoryId.trim(), req.currentUser!.uid);
    res.json(result);
  } catch (err) {
    console.error('POST /api/subscriptions error:', err);
    res.status(500).json({ error: 'Failed to toggle space subscription.' });
  }
});

// Notifications
app.get('/api/notifications', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const notifications = await repo.listNotifications(req.currentUser!.uid);
    res.json({ notifications });
  } catch (err) {
    console.error('GET /api/notifications error:', err);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

app.post('/api/notifications/read-all', requireAuth, async (req: AuthedRequest, res) => {
  try {
    await repo.markAllNotificationsRead(req.currentUser!.uid);
    res.json({ read: true });
  } catch (err) {
    console.error('POST /api/notifications/read-all error:', err);
    res.status(500).json({ error: 'Failed to mark notifications as read.' });
  }
});

app.post('/api/notifications/:id/read', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const ok = await repo.markNotificationRead(req.params.id, req.currentUser!.uid);
    if (!ok) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    res.json({ read: true });
  } catch (err) {
    console.error('POST /api/notifications/:id/read error:', err);
    res.status(500).json({ error: 'Failed to mark notification as read.' });
  }
});

// Public community settings (strips private webhookUrl)
app.get('/api/settings', async (_req, res) => {
  try {
    const settings = await repo.getSettings();
    res.json({ settings: toPublicSettings(settings) });
  } catch (err) {
    console.error('GET /api/settings error:', err);
    res.status(500).json({ error: 'Failed to load community settings.' });
  }
});

// Public live community analytics
app.get('/api/analytics', async (_req, res) => {
  try {
    const analytics = await repo.getAnalytics();
    res.json({ analytics });
  } catch (err) {
    console.error('GET /api/analytics error:', err);
    res.status(500).json({ error: 'Failed to load community analytics.' });
  }
});

// Public members & leaderboard (strips private email)
app.get('/api/members', async (_req, res) => {
  try {
    const users = await repo.listUsers();
    res.json({ members: users.map(toPublicUser) });
  } catch (err) {
    console.error('GET /api/members error:', err);
    res.status(500).json({ error: 'Failed to load members.' });
  }
});

// Admin: community settings & webhook configuration
app.get('/api/admin/settings', requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (req.currentUser!.role !== 'admin') {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const settings = await repo.getSettings();
    res.json({ settings });
  } catch (err) {
    console.error('GET /api/admin/settings error:', err);
    res.status(500).json({ error: 'Failed to load admin settings.' });
  }
});

app.patch('/api/admin/settings', requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (req.currentUser!.role !== 'admin') {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const {
      communityName,
      tagline,
      brandColor,
      announcementBanner,
      webhookUrl,
      webhookEvents,
    } = req.body || {};

    const patch: Partial<Omit<CommunitySettings, 'id' | 'updatedAt'>> = {};

    if (communityName !== undefined) {
      if (typeof communityName !== 'string' || !communityName.trim()) {
        res.status(400).json({ error: 'Community name cannot be empty.' });
        return;
      }
      patch.communityName = communityName;
    }
    if (tagline !== undefined) {
      if (typeof tagline !== 'string') {
        res.status(400).json({ error: 'Tagline must be a string.' });
        return;
      }
      patch.tagline = tagline;
    }
    if (brandColor !== undefined) {
      if (typeof brandColor !== 'string' || !HEX_COLOR_RE.test(brandColor.trim())) {
        res.status(400).json({ error: 'Brand color must be a valid hex color (e.g. #1D4ED8).' });
        return;
      }
      patch.brandColor = brandColor.trim();
    }
    if (announcementBanner !== undefined) {
      if (typeof announcementBanner !== 'string') {
        res.status(400).json({ error: 'Announcement banner must be a string.' });
        return;
      }
      patch.announcementBanner = announcementBanner;
    }
    if (webhookUrl !== undefined) {
      if (typeof webhookUrl !== 'string') {
        res.status(400).json({ error: 'Webhook URL must be a string.' });
        return;
      }
      const trimmedUrl = webhookUrl.trim();
      if (trimmedUrl && !isValidWebhookUrl(trimmedUrl)) {
        res.status(400).json({
          error: 'Webhook URL must be a valid public https:// URL (localhost and private IPs are blocked).',
        });
        return;
      }
      patch.webhookUrl = trimmedUrl;
    }
    if (webhookEvents !== undefined) {
      if (!Array.isArray(webhookEvents)) {
        res.status(400).json({ error: 'Webhook events must be an array.' });
        return;
      }
      patch.webhookEvents = webhookEvents.filter(
        (ev): ev is string => typeof ev === 'string' && VALID_WEBHOOK_EVENTS.includes(ev)
      );
    }

    const settings = await repo.updateSettings(patch);
    res.json({ settings });
  } catch (err) {
    console.error('PATCH /api/admin/settings error:', err);
    res.status(500).json({ error: 'Failed to update settings.' });
  }
});

// Admin: update member role
app.patch('/api/admin/users/:uid/role', requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (req.currentUser!.role !== 'admin') {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const { role } = req.body || {};
    if (!VALID_ROLES.includes(role)) {
      res.status(400).json({ error: 'Invalid role.' });
      return;
    }
    const updated = await repo.updateUserRole(req.params.uid, role);
    if (!updated) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }
    res.json({ member: toPublicUser(updated) });
  } catch (err) {
    console.error('PATCH /api/admin/users/:uid/role error:', err);
    res.status(500).json({ error: 'Failed to update role.' });
  }
});

// Admin: data export (JSON or MySQL SQL dump)
app.get('/api/admin/export', requireAuth, async (req: AuthedRequest, res) => {
  try {
    if (req.currentUser!.role !== 'admin') {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const format = req.query.format === 'sql' ? 'sql' : 'json';
    const data = await repo.exportAllData();
    const stamp = new Date().toISOString().slice(0, 10);

    if (format === 'sql') {
      const sql = generateMySqlDump(data);
      res.setHeader('Content-Type', 'application/sql; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="nancommunity-export-${stamp}.sql"`);
      res.send(sql);
      return;
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="nancommunity-export-${stamp}.json"`);
    res.send(JSON.stringify(data, null, 2));
  } catch (err) {
    console.error('GET /api/admin/export error:', err);
    res.status(500).json({ error: 'Failed to export community data.' });
  }
});

// Serve built React SPA
const clientDir = path.resolve(process.cwd(), 'dist/client');
if (fs.existsSync(clientDir)) {
  app.use(express.static(clientDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(clientDir, 'index.html'));
  });
}

const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.listen(port, host, () => {
  console.log(`NanCommunity running at http://localhost:${port}`);
});
