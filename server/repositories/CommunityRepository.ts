import {
  Category,
  CommunityAnalytics,
  CommunityExport,
  CommunitySettings,
  IdeaStatus,
  Notification,
  Post,
  PostFilters,
  PostStatus,
  PostType,
  Reply,
  toPublicUser,
  User,
  UserRole,
  VoteTargetType,
} from '../types';

export const DEFAULT_COMMUNITY_SETTINGS: Omit<CommunitySettings, 'updatedAt'> = {
  id: 'default',
  communityName: 'NanCommunity',
  tagline:
    'Find verified answers, vote on upcoming product ideas, and learn proven workflows from fellow customers.',
  brandColor: '#1D4ED8',
  announcementBanner: '',
  webhookUrl: '',
  webhookEvents: ['new_question', 'new_idea', 'escalation'],
};

const IDEA_PIPELINE_STAGES: { status: string; label: string }[] = [
  { status: 'submitted', label: 'Submitted' },
  { status: 'under_review', label: 'Under Review' },
  { status: 'planned', label: 'Planned' },
  { status: 'in_progress', label: 'In Progress' },
  { status: 'shipped', label: 'Shipped' },
  { status: 'declined', label: 'Declined' },
];

export function computeCommunityAnalytics(
  posts: Post[],
  categories: Category[],
  users: User[]
): CommunityAnalytics {
  const totalPosts = posts.length;
  const totalReplies = posts.reduce((sum, p) => sum + (p.replyCount || 0), 0);
  const totalMembers = users.length;
  const totalViews = posts.reduce((sum, p) => sum + (p.viewCount || 0), 0);

  const questions = posts.filter((p) => p.type === 'question');
  const totalQuestions = questions.length;
  const solvedQuestionsList = questions.filter((p) => p.status === 'solved');
  const solvedQuestions = solvedQuestionsList.length;
  const unansweredQuestions = questions.filter((p) => p.status !== 'solved').length;
  const resolutionRatePct =
    totalQuestions > 0 ? Math.round((solvedQuestions / totalQuestions) * 100) : 0;
  const avgRepliesPerTopic =
    totalPosts > 0 ? Number((totalReplies / totalPosts).toFixed(1)) : 0;

  const solvedQuestionViews = solvedQuestionsList.reduce((sum, p) => sum + (p.viewCount || 0), 0);
  const kbGuideViews = posts
    .filter((p) => p.type === 'article')
    .reduce((sum, p) => sum + (p.viewCount || 0), 0);
  const estimatedDeflectedTickets = Math.round(solvedQuestionViews * 0.35 + kbGuideViews * 0.25);

  const ideas = posts.filter((p) => p.type === 'idea');
  const ideaPipeline = IDEA_PIPELINE_STAGES.map(({ status, label }) => {
    const matching = ideas.filter((p) => (p.ideaStatus || 'submitted') === status);
    return {
      status,
      label,
      count: matching.length,
      votes: matching.reduce((sum, p) => sum + (p.upvoteCount || 0), 0),
    };
  });

  const spaceBreakdown = categories.map((c) => {
    const catPosts = posts.filter((p) => p.categoryId === c.id);
    return {
      id: c.id,
      name: c.name,
      accentColor: c.accentColor,
      postCount: catPosts.length,
      replies: catPosts.reduce((sum, p) => sum + (p.replyCount || 0), 0),
    };
  });

  const tagCounts = new Map<string, number>();
  for (const p of posts) {
    for (const rawTag of p.tags || []) {
      const tag = rawTag.trim().toLowerCase();
      if (!tag) continue;
      tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
    }
  }
  const trendingTags = Array.from(tagCounts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, 10);

  const topSolvers = [...users]
    .sort(
      (a, b) =>
        (b.solutionCount || 0) - (a.solutionCount || 0) ||
        (b.points || 0) - (a.points || 0) ||
        a.displayName.localeCompare(b.displayName)
    )
    .slice(0, 5)
    .map(toPublicUser);

  const unansweredQueue = questions
    .filter((p) => p.status !== 'solved' && p.status !== 'closed')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(0, 10);

  return {
    totalPosts,
    totalReplies,
    totalMembers,
    totalViews,
    totalQuestions,
    solvedQuestions,
    unansweredQuestions,
    resolutionRatePct,
    avgRepliesPerTopic,
    estimatedDeflectedTickets,
    ideaPipeline,
    spaceBreakdown,
    trendingTags,
    topSolvers,
    unansweredQueue,
  };
}

export interface CreatePostInput {
  type: PostType;
  categoryId: string;
  title: string;
  body: string;
  tags: string[];
  author: User;
}

export interface UpdatePostInput {
  title?: string;
  body?: string;
  tags?: string[];
  categoryId?: string;
  status?: PostStatus;
  ideaStatus?: IdeaStatus;
  isPinned?: boolean;
}

export interface CreateReplyInput {
  postId: string;
  body: string;
  author: User;
}

export interface CreateCategoryInput {
  id: string;
  name: string;
  description: string;
  icon: string;
  accentColor: string;
  defaultPostType: PostType;
}

export interface CommunityRepository {
  readonly driver: 'firestore' | 'mysql';

  init(): Promise<void>;

  // Users
  getOrCreateUser(input: {
    uid: string;
    displayName: string;
    email: string;
    photoURL: string;
  }): Promise<User>;
  getUserById(uid: string): Promise<User | null>;
  listUsers(): Promise<User[]>;
  updateUserProfile(
    uid: string,
    patch: { displayName?: string; bio?: string; company?: string }
  ): Promise<User | null>;
  updateUserRole(uid: string, role: UserRole): Promise<User | null>;

  // Categories
  listCategories(): Promise<Category[]>;
  createCategory(input: CreateCategoryInput): Promise<Category>;

  // Posts
  listPosts(filters?: PostFilters): Promise<Post[]>;
  getPostById(id: string): Promise<Post | null>;
  createPost(input: CreatePostInput): Promise<Post>;
  updatePost(id: string, patch: UpdatePostInput): Promise<Post | null>;
  deletePost(id: string): Promise<boolean>;
  incrementPostViews(id: string): Promise<void>;

  // Replies
  listRepliesByPost(postId: string): Promise<Reply[]>;
  getReplyById(id: string): Promise<Reply | null>;
  createReply(input: CreateReplyInput): Promise<Reply>;
  deleteReply(id: string): Promise<boolean>;
  setAcceptedReply(postId: string, replyId: string | null): Promise<Post | null>;

  // Votes & Bookmarks
  toggleVote(
    targetType: VoteTargetType,
    targetId: string,
    userId: string
  ): Promise<{ voted: boolean; upvoteCount: number }>;
  getUserVotes(userId: string): Promise<string[]>;
  toggleBookmark(postId: string, userId: string): Promise<{ bookmarked: boolean }>;
  getUserBookmarks(userId: string): Promise<string[]>;

  // Notifications
  listNotifications(userId: string): Promise<Notification[]>;
  createNotification(input: Omit<Notification, 'id' | 'isRead' | 'createdAt'>): Promise<Notification>;
  markNotificationRead(id: string, userId: string): Promise<boolean>;
  markAllNotificationsRead(userId: string): Promise<void>;

  // Space Subscriptions
  toggleSpaceSubscription(categoryId: string, userId: string): Promise<{ subscribed: boolean }>;
  getUserSubscriptions(userId: string): Promise<string[]>;
  listCategorySubscribers(categoryId: string): Promise<string[]>;

  // Community Settings
  getSettings(): Promise<CommunitySettings>;
  updateSettings(
    patch: Partial<Omit<CommunitySettings, 'id' | 'updatedAt'>>
  ): Promise<CommunitySettings>;

  // Analytics
  getAnalytics(): Promise<CommunityAnalytics>;

  // Portability Export
  exportAllData(): Promise<CommunityExport>;
}
