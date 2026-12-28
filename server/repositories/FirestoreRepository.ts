import crypto from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';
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

export class FirestoreRepository implements CommunityRepository {
  readonly driver = 'firestore' as const;
  private initialized = false;

  constructor(private readonly db: Firestore) {}

  async init(): Promise<void> {
    if (this.initialized) return;
    const catSnap = await this.db.collection('categories').limit(1).get();
    if (catSnap.empty) {
      const batch = this.db.batch();
      for (const u of SEED_USERS) {
        batch.set(this.db.collection('users').doc(u.uid), u);
      }
      for (const c of SEED_CATEGORIES) {
        batch.set(this.db.collection('categories').doc(c.id), c);
      }
      for (const p of SEED_POSTS) {
        batch.set(this.db.collection('posts').doc(p.id), p);
      }
      for (const r of SEED_REPLIES) {
        batch.set(this.db.collection('replies').doc(r.id), r);
      }
      await batch.commit();
    }
    this.initialized = true;
  }

  private async adjustUserStats(
    uid: string,
    delta: { points?: number; postCount?: number; replyCount?: number; solutionCount?: number }
  ): Promise<void> {
    const ref = this.db.collection('users').doc(uid);
    const snap = await ref.get();
    if (!snap.exists) return;
    const user = snap.data() as User;
    const points = Math.max(0, (user.points || 0) + (delta.points || 0));
    const postCount = Math.max(0, (user.postCount || 0) + (delta.postCount || 0));
    const replyCount = Math.max(0, (user.replyCount || 0) + (delta.replyCount || 0));
    const solutionCount = Math.max(0, (user.solutionCount || 0) + (delta.solutionCount || 0));
    const rank = computeRank(points);
    const badges = computeBadges({
      role: user.role,
      postCount,
      replyCount,
      solutionCount,
      points,
      badges: user.badges,
    });
    await ref.update({
      points,
      postCount,
      replyCount,
      solutionCount,
      rank,
      badges,
      updatedAt: new Date().toISOString(),
    });
  }

  async getOrCreateUser(input: {
    uid: string;
    displayName: string;
    email: string;
    photoURL: string;
  }): Promise<User> {
    const ref = this.db.collection('users').doc(input.uid);
    const snap = await ref.get();
    const now = new Date().toISOString();

    if (snap.exists) {
      const existing = snap.data() as User;
      const updates: Partial<User> = {};
      if (!existing.photoURL && input.photoURL) updates.photoURL = input.photoURL;
      if (!existing.email && input.email) updates.email = input.email;
      if (Object.keys(updates).length > 0) {
        updates.updatedAt = now;
        await ref.update(updates);
        return { ...existing, ...updates };
      }
      return existing;
    }

    // Bootstrap the first real signed-in user as community admin if no admin exists yet
    const adminSnap = await this.db.collection('users').where('role', '==', 'admin').limit(1).get();
    const role: UserRole = adminSnap.empty ? 'admin' : 'member';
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
      badges: computeBadges({
        role,
        postCount: 0,
        replyCount: 0,
        solutionCount: 0,
        points: 10,
      }),
      postCount: 0,
      replyCount: 0,
      solutionCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    await ref.set(user);
    return user;
  }

  async getUserById(uid: string): Promise<User | null> {
    const snap = await this.db.collection('users').doc(uid).get();
    return snap.exists ? (snap.data() as User) : null;
  }

  async listUsers(): Promise<User[]> {
    const snap = await this.db.collection('users').get();
    const users = snap.docs.map((d) => d.data() as User);
    return users.sort((a, b) => b.points - a.points || a.displayName.localeCompare(b.displayName));
  }

  async updateUserProfile(
    uid: string,
    patch: { displayName?: string; bio?: string; company?: string }
  ): Promise<User | null> {
    const ref = this.db.collection('users').doc(uid);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const updates: Partial<User> = { updatedAt: new Date().toISOString() };
    if (patch.displayName !== undefined) updates.displayName = patch.displayName.trim().slice(0, 80);
    if (patch.bio !== undefined) updates.bio = patch.bio.trim().slice(0, 300);
    if (patch.company !== undefined) updates.company = patch.company.trim().slice(0, 100);
    await ref.update(updates);
    return { ...(snap.data() as User), ...updates };
  }

  async updateUserRole(uid: string, role: UserRole): Promise<User | null> {
    const ref = this.db.collection('users').doc(uid);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const existing = snap.data() as User;
    const badges = computeBadges({
      role,
      postCount: existing.postCount,
      replyCount: existing.replyCount,
      solutionCount: existing.solutionCount,
      points: existing.points,
      badges: existing.badges,
    });
    const updates: Partial<User> = { role, badges, updatedAt: new Date().toISOString() };
    await ref.update(updates);
    return { ...existing, ...updates };
  }

  async listCategories(): Promise<Category[]> {
    const snap = await this.db.collection('categories').get();
    const cats = snap.docs.map((d) => d.data() as Category);
    return cats.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  }

  async createCategory(input: CreateCategoryInput): Promise<Category> {
    const existing = await this.listCategories();
    const maxSort = existing.reduce((m, c) => Math.max(m, c.sortOrder), 0);
    const cat: Category = {
      id: input.id,
      name: input.name.trim().slice(0, 80),
      description: input.description.trim().slice(0, 240),
      icon: input.icon || 'message-square',
      accentColor: input.accentColor || '#1D4ED8',
      defaultPostType: input.defaultPostType,
      sortOrder: maxSort + 1,
      postCount: 0,
      createdAt: new Date().toISOString(),
    };
    await this.db.collection('categories').doc(cat.id).set(cat);
    return cat;
  }

  async listPosts(filters: PostFilters = {}): Promise<Post[]> {
    const snap = await this.db.collection('posts').get();
    let posts = snap.docs.map((d) => d.data() as Post);

    if (filters.type) posts = posts.filter((p) => p.type === filters.type);
    if (filters.categoryId) posts = posts.filter((p) => p.categoryId === filters.categoryId);
    if (filters.authorId) posts = posts.filter((p) => p.authorId === filters.authorId);
    if (filters.bookmarkedPostIds) {
      const set = new Set(filters.bookmarkedPostIds);
      posts = posts.filter((p) => set.has(p.id));
    }
    if (filters.status === 'unanswered') {
      posts = posts.filter((p) => p.type === 'question' && p.status !== 'solved');
    } else if (filters.status) {
      posts = posts.filter((p) => p.status === filters.status);
    }
    if (filters.ideaStatus) {
      posts = posts.filter((p) => p.ideaStatus === filters.ideaStatus);
    }
    if (filters.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      posts = posts.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.body.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q)) ||
          p.authorName.toLowerCase().includes(q)
      );
    }

    const sort = filters.sort || 'latest';
    posts.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      if (sort === 'top') return b.upvoteCount - a.upvoteCount || b.createdAt.localeCompare(a.createdAt);
      if (sort === 'active') return b.updatedAt.localeCompare(a.updatedAt);
      return b.createdAt.localeCompare(a.createdAt);
    });
    return posts;
  }

  async getPostById(id: string): Promise<Post | null> {
    const snap = await this.db.collection('posts').doc(id).get();
    return snap.exists ? (snap.data() as Post) : null;
  }

  async createPost(input: CreatePostInput): Promise<Post> {
    const now = new Date().toISOString();
    const id = `post_${genId()}`;
    const post: Post = {
      id,
      type: input.type,
      categoryId: input.categoryId,
      title: input.title.trim().slice(0, 160),
      body: input.body.trim().slice(0, 12000),
      tags: input.tags
        .map((t) => t.trim().toLowerCase().replace(/[^a-z0-9-]/g, ''))
        .filter(Boolean)
        .slice(0, 5),
      authorId: input.author.uid,
      authorName: input.author.displayName,
      authorAvatar: input.author.photoURL || '',
      authorRank: input.author.rank,
      status: 'open',
      ideaStatus: input.type === 'idea' ? 'submitted' : '',
      acceptedReplyId: '',
      upvoteCount: 1,
      replyCount: 0,
      viewCount: 1,
      isPinned: false,
      createdAt: now,
      updatedAt: now,
    };

    const voteId = `post_${id}_${input.author.uid}`;
    const autoVote: Vote = {
      id: voteId,
      targetType: 'post',
      targetId: id,
      userId: input.author.uid,
      createdAt: now,
    };

    const batch = this.db.batch();
    batch.set(this.db.collection('posts').doc(id), post);
    batch.set(this.db.collection('votes').doc(voteId), autoVote);
    await batch.commit();

    const catRef = this.db.collection('categories').doc(input.categoryId);
    const catSnap = await catRef.get();
    if (catSnap.exists) {
      const cat = catSnap.data() as Category;
      await catRef.update({ postCount: (cat.postCount || 0) + 1 });
    }

    await this.adjustUserStats(input.author.uid, { points: 10, postCount: 1 });
    return post;
  }

  async updatePost(id: string, patch: UpdatePostInput): Promise<Post | null> {
    const ref = this.db.collection('posts').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const existing = snap.data() as Post;
    const updates: Partial<Post> = { updatedAt: new Date().toISOString() };
    if (patch.title !== undefined) updates.title = patch.title.trim().slice(0, 160);
    if (patch.body !== undefined) updates.body = patch.body.trim().slice(0, 12000);
    if (patch.tags !== undefined) {
      updates.tags = patch.tags
        .map((t) => t.trim().toLowerCase().replace(/[^a-z0-9-]/g, ''))
        .filter(Boolean)
        .slice(0, 5);
    }
    if (patch.categoryId !== undefined) updates.categoryId = patch.categoryId;
    if (patch.status !== undefined) updates.status = patch.status;
    if (patch.ideaStatus !== undefined) updates.ideaStatus = patch.ideaStatus;
    if (patch.isPinned !== undefined) updates.isPinned = patch.isPinned;

    await ref.update(updates);
    return { ...existing, ...updates };
  }

  async deletePost(id: string): Promise<boolean> {
    const ref = this.db.collection('posts').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    const post = snap.data() as Post;

    const [repliesSnap, bookmarksSnap] = await Promise.all([
      this.db.collection('replies').where('postId', '==', id).get(),
      this.db.collection('bookmarks').where('postId', '==', id).get(),
    ]);

    const batch = this.db.batch();
    batch.delete(ref);
    repliesSnap.docs.forEach((d) => batch.delete(d.ref));
    bookmarksSnap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();

    const catRef = this.db.collection('categories').doc(post.categoryId);
    const catSnap = await catRef.get();
    if (catSnap.exists) {
      const cat = catSnap.data() as Category;
      await catRef.update({ postCount: Math.max(0, (cat.postCount || 1) - 1) });
    }
    await this.adjustUserStats(post.authorId, { postCount: -1 });
    return true;
  }

  async incrementPostViews(id: string): Promise<void> {
    const ref = this.db.collection('posts').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return;
    const post = snap.data() as Post;
    await ref.update({ viewCount: (post.viewCount || 0) + 1 });
  }

  async listRepliesByPost(postId: string): Promise<Reply[]> {
    const snap = await this.db.collection('replies').where('postId', '==', postId).get();
    const replies = snap.docs.map((d) => d.data() as Reply);
    return replies.sort((a, b) => {
      if (a.isAccepted !== b.isAccepted) return a.isAccepted ? -1 : 1;
      return a.createdAt.localeCompare(b.createdAt);
    });
  }

  async getReplyById(id: string): Promise<Reply | null> {
    const snap = await this.db.collection('replies').doc(id).get();
    return snap.exists ? (snap.data() as Reply) : null;
  }

  async createReply(input: CreateReplyInput): Promise<Reply> {
    const now = new Date().toISOString();
    const id = `reply_${genId()}`;
    const reply: Reply = {
      id,
      postId: input.postId,
      authorId: input.author.uid,
      authorName: input.author.displayName,
      authorAvatar: input.author.photoURL || '',
      authorRank: input.author.rank,
      body: input.body.trim().slice(0, 8000),
      isAccepted: false,
      upvoteCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    await this.db.collection('replies').doc(id).set(reply);

    const postRef = this.db.collection('posts').doc(input.postId);
    const postSnap = await postRef.get();
    if (postSnap.exists) {
      const post = postSnap.data() as Post;
      await postRef.update({
        replyCount: (post.replyCount || 0) + 1,
        updatedAt: now,
      });
    }

    await this.adjustUserStats(input.author.uid, { points: 5, replyCount: 1 });
    return reply;
  }

  async deleteReply(id: string): Promise<boolean> {
    const ref = this.db.collection('replies').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    const reply = snap.data() as Reply;
    await ref.delete();

    const postRef = this.db.collection('posts').doc(reply.postId);
    const postSnap = await postRef.get();
    if (postSnap.exists) {
      const post = postSnap.data() as Post;
      const updates: Partial<Post> = {
        replyCount: Math.max(0, (post.replyCount || 1) - 1),
      };
      if (post.acceptedReplyId === id) {
        updates.acceptedReplyId = '';
        updates.status = 'open';
      }
      await postRef.update(updates);
    }
    await this.adjustUserStats(reply.authorId, { replyCount: -1 });
    return true;
  }

  async setAcceptedReply(postId: string, replyId: string | null): Promise<Post | null> {
    const postRef = this.db.collection('posts').doc(postId);
    const postSnap = await postRef.get();
    if (!postSnap.exists) return null;
    const post = postSnap.data() as Post;

    const repliesSnap = await this.db.collection('replies').where('postId', '==', postId).get();
    const batch = this.db.batch();
    let newSolverUid: string | null = null;
    let prevSolverUid: string | null = null;

    for (const d of repliesSnap.docs) {
      const r = d.data() as Reply;
      if (r.isAccepted && r.id !== replyId) {
        prevSolverUid = r.authorId;
        batch.update(d.ref, { isAccepted: false });
      }
      if (replyId && r.id === replyId) {
        if (!r.isAccepted) newSolverUid = r.authorId;
        batch.update(d.ref, { isAccepted: true });
      }
    }

    const updatedPost: Partial<Post> = {
      acceptedReplyId: replyId || '',
      status: replyId ? 'solved' : 'open',
      updatedAt: new Date().toISOString(),
    };
    batch.update(postRef, updatedPost);
    await batch.commit();

    if (prevSolverUid) {
      await this.adjustUserStats(prevSolverUid, { points: -25, solutionCount: -1 });
    }
    if (newSolverUid) {
      await this.adjustUserStats(newSolverUid, { points: 25, solutionCount: 1 });
    }
    return { ...post, ...updatedPost };
  }

  async toggleVote(
    targetType: VoteTargetType,
    targetId: string,
    userId: string
  ): Promise<{ voted: boolean; upvoteCount: number }> {
    const voteId = `${targetType}_${targetId}_${userId}`;
    const voteRef = this.db.collection('votes').doc(voteId);
    const targetCol = targetType === 'post' ? 'posts' : 'replies';
    const targetRef = this.db.collection(targetCol).doc(targetId);

    const [voteSnap, targetSnap] = await Promise.all([voteRef.get(), targetRef.get()]);
    if (!targetSnap.exists) {
      throw new Error(`${targetType} not found`);
    }
    const target = targetSnap.data() as Post | Reply;
    const currentCount = target.upvoteCount || 0;

    if (voteSnap.exists) {
      const nextCount = Math.max(0, currentCount - 1);
      const batch = this.db.batch();
      batch.delete(voteRef);
      batch.update(targetRef, { upvoteCount: nextCount });
      await batch.commit();
      if (target.authorId !== userId) {
        await this.adjustUserStats(target.authorId, { points: -2 });
      }
      return { voted: false, upvoteCount: nextCount };
    } else {
      const nextCount = currentCount + 1;
      const vote: Vote = {
        id: voteId,
        targetType,
        targetId,
        userId,
        createdAt: new Date().toISOString(),
      };
      const batch = this.db.batch();
      batch.set(voteRef, vote);
      batch.update(targetRef, { upvoteCount: nextCount });
      await batch.commit();
      if (target.authorId !== userId) {
        await this.adjustUserStats(target.authorId, { points: 2 });
      }
      return { voted: true, upvoteCount: nextCount };
    }
  }

  async getUserVotes(userId: string): Promise<string[]> {
    const snap = await this.db.collection('votes').where('userId', '==', userId).get();
    return snap.docs.map((d) => {
      const v = d.data() as Vote;
      return `${v.targetType}:${v.targetId}`;
    });
  }

  async toggleBookmark(postId: string, userId: string): Promise<{ bookmarked: boolean }> {
    const id = `${userId}_${postId}`;
    const ref = this.db.collection('bookmarks').doc(id);
    const snap = await ref.get();
    if (snap.exists) {
      await ref.delete();
      return { bookmarked: false };
    }
    const bookmark: Bookmark = {
      id,
      userId,
      postId,
      createdAt: new Date().toISOString(),
    };
    await ref.set(bookmark);
    return { bookmarked: true };
  }

  async getUserBookmarks(userId: string): Promise<string[]> {
    const snap = await this.db.collection('bookmarks').where('userId', '==', userId).get();
    return snap.docs.map((d) => (d.data() as Bookmark).postId);
  }

  // Notifications
  async listNotifications(userId: string): Promise<Notification[]> {
    // Single-field query + JS sort avoids composite Firestore index requirements
    const snap = await this.db.collection('notifications').where('userId', '==', userId).get();
    return snap.docs
      .map((d) => d.data() as Notification)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 30);
  }

  async createNotification(
    input: Omit<Notification, 'id' | 'isRead' | 'createdAt'>
  ): Promise<Notification> {
    const id = `notif_${genId()}`;
    const notification: Notification = {
      id,
      userId: input.userId,
      type: input.type,
      title: input.title.trim().slice(0, 160),
      message: input.message.trim().slice(0, 300),
      postId: (input.postId || '').slice(0, 64),
      actorName: (input.actorName || '').trim().slice(0, 80),
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    await this.db.collection('notifications').doc(id).set(notification);
    return notification;
  }

  async markNotificationRead(id: string, userId: string): Promise<boolean> {
    const ref = this.db.collection('notifications').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return false;
    const notif = snap.data() as Notification;
    if (notif.userId !== userId) return false;
    if (!notif.isRead) {
      await ref.update({ isRead: true });
    }
    return true;
  }

  async markAllNotificationsRead(userId: string): Promise<void> {
    const snap = await this.db.collection('notifications').where('userId', '==', userId).get();
    const unreadDocs = snap.docs.filter((d) => !(d.data() as Notification).isRead);
    if (unreadDocs.length === 0) return;

    const chunkSize = 400;
    for (let i = 0; i < unreadDocs.length; i += chunkSize) {
      const batch = this.db.batch();
      for (const doc of unreadDocs.slice(i, i + chunkSize)) {
        batch.update(doc.ref, { isRead: true });
      }
      await batch.commit();
    }
  }

  // Space Subscriptions
  async toggleSpaceSubscription(
    categoryId: string,
    userId: string
  ): Promise<{ subscribed: boolean }> {
    const id = `${userId}_${categoryId}`;
    const ref = this.db.collection('subscriptions').doc(id);
    const snap = await ref.get();
    if (snap.exists) {
      await ref.delete();
      return { subscribed: false };
    }
    const sub: SpaceSubscription = {
      id,
      userId,
      categoryId,
      digestFrequency: 'instant',
      createdAt: new Date().toISOString(),
    };
    await ref.set(sub);
    return { subscribed: true };
  }

  async getUserSubscriptions(userId: string): Promise<string[]> {
    const snap = await this.db.collection('subscriptions').where('userId', '==', userId).get();
    return snap.docs.map((d) => (d.data() as SpaceSubscription).categoryId);
  }

  async listCategorySubscribers(categoryId: string): Promise<string[]> {
    const snap = await this.db
      .collection('subscriptions')
      .where('categoryId', '==', categoryId)
      .get();
    return snap.docs.map((d) => (d.data() as SpaceSubscription).userId);
  }

  // Community Settings
  async getSettings(): Promise<CommunitySettings> {
    const snap = await this.db.collection('settings').doc('default').get();
    if (!snap.exists) {
      return {
        ...DEFAULT_COMMUNITY_SETTINGS,
        webhookEvents: [...DEFAULT_COMMUNITY_SETTINGS.webhookEvents],
        updatedAt: new Date().toISOString(),
      };
    }
    const data = snap.data() as Partial<CommunitySettings>;
    return {
      ...DEFAULT_COMMUNITY_SETTINGS,
      ...data,
      id: 'default',
      webhookEvents: Array.isArray(data.webhookEvents)
        ? data.webhookEvents.map(String)
        : [...DEFAULT_COMMUNITY_SETTINGS.webhookEvents],
      updatedAt: data.updatedAt || new Date().toISOString(),
    };
  }

  async updateSettings(
    patch: Partial<Omit<CommunitySettings, 'id' | 'updatedAt'>>
  ): Promise<CommunitySettings> {
    const current = await this.getSettings();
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
      updatedAt: new Date().toISOString(),
    };
    await this.db.collection('settings').doc('default').set(next);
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
      this.db.collection('users').get(),
      this.db.collection('categories').get(),
      this.db.collection('posts').get(),
      this.db.collection('replies').get(),
      this.db.collection('votes').get(),
      this.db.collection('bookmarks').get(),
      this.db.collection('notifications').get(),
      this.db.collection('subscriptions').get(),
      this.db.collection('settings').get(),
    ]);

    return {
      exportedAt: new Date().toISOString(),
      sourceDriver: 'firestore',
      schemaVersion: '2.0.0',
      users: usersSnap.docs.map((d) => d.data() as User),
      categories: catsSnap.docs.map((d) => d.data() as Category),
      posts: postsSnap.docs.map((d) => d.data() as Post),
      replies: repliesSnap.docs.map((d) => d.data() as Reply),
      votes: votesSnap.docs.map((d) => d.data() as Vote),
      bookmarks: bookmarksSnap.docs.map((d) => d.data() as Bookmark),
      notifications: notificationsSnap.docs.map((d) => d.data() as Notification),
      subscriptions: subscriptionsSnap.docs.map((d) => d.data() as SpaceSubscription),
      settings: settingsSnap.docs.map((d) => d.data() as CommunitySettings),
    };
  }
}
