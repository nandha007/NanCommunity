export type UserRole = 'member' | 'moderator' | 'admin';
export type PostType = 'question' | 'discussion' | 'idea' | 'article';
export type PostStatus = 'open' | 'solved' | 'closed';
export type IdeaStatus =
  | ''
  | 'submitted'
  | 'under_review'
  | 'planned'
  | 'in_progress'
  | 'shipped'
  | 'declined';
export type NotificationType = 'reply' | 'solution' | 'idea_status' | 'space_post' | 'escalation';

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  photoURL: string;
  bio: string;
  company: string;
  role: UserRole;
  points: number;
  rank: string;
  badges: string[];
  postCount: number;
  replyCount: number;
  solutionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  description: string;
  icon: string;
  accentColor: string;
  defaultPostType: PostType;
  sortOrder: number;
  postCount: number;
  createdAt: string;
}

export interface Post {
  id: string;
  type: PostType;
  categoryId: string;
  title: string;
  body: string;
  tags: string[];
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorRank: string;
  status: PostStatus;
  ideaStatus: IdeaStatus;
  acceptedReplyId: string;
  upvoteCount: number;
  replyCount: number;
  viewCount: number;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Reply {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorRank: string;
  body: string;
  isAccepted: boolean;
  upvoteCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  postId: string;
  actorName: string;
  isRead: boolean;
  createdAt: string;
}

export interface CommunitySettings {
  id: string;
  communityName: string;
  tagline: string;
  brandColor: string;
  announcementBanner: string;
  webhookUrl?: string;
  hasWebhook?: boolean;
  webhookEvents: string[];
  updatedAt: string;
}

export interface CommunityAnalytics {
  totalPosts: number;
  totalReplies: number;
  totalMembers: number;
  totalViews: number;
  totalQuestions: number;
  solvedQuestions: number;
  unansweredQuestions: number;
  resolutionRatePct: number;
  avgRepliesPerTopic: number;
  estimatedDeflectedTickets: number;
  ideaPipeline: { status: string; label: string; count: number; votes: number }[];
  spaceBreakdown: { id: string; name: string; accentColor: string; postCount: number; replies: number }[];
  trendingTags: { tag: string; count: number }[];
  topSolvers: UserProfile[];
  unansweredQueue: Post[];
}

export type NavSection = 'home' | 'qa' | 'ideas' | 'kb' | 'members' | 'analytics';

export const IDEA_STATUS_LABELS: Record<Exclude<IdeaStatus, ''>, string> = {
  submitted: 'Submitted',
  under_review: 'Under Review',
  planned: 'Planned',
  in_progress: 'In Progress',
  shipped: 'Shipped',
  declined: 'Declined',
};

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
