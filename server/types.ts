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
export type VoteTargetType = 'post' | 'reply';

export interface User {
  uid: string;
  displayName: string;
  email: string;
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

export type PublicUser = Omit<User, 'email'>;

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

export interface Vote {
  id: string;
  targetType: VoteTargetType;
  targetId: string;
  userId: string;
  createdAt: string;
}

export interface Bookmark {
  id: string;
  userId: string;
  postId: string;
  createdAt: string;
}

export interface PostFilters {
  type?: PostType;
  categoryId?: string;
  status?: PostStatus | 'unanswered';
  ideaStatus?: IdeaStatus;
  search?: string;
  sort?: 'latest' | 'top' | 'active';
  authorId?: string;
  bookmarkedPostIds?: string[];
}

export interface CommunityExport {
  exportedAt: string;
  sourceDriver: 'firestore' | 'mysql';
  schemaVersion: string;
  users: User[];
  categories: Category[];
  posts: Post[];
  replies: Reply[];
  votes: Vote[];
  bookmarks: Bookmark[];
}

export function computeRank(points: number): string {
  if (points >= 500) return 'Legend';
  if (points >= 200) return 'Champion';
  if (points >= 75) return 'Contributor';
  if (points >= 20) return 'Explorer';
  return 'Newcomer';
}

export function computeBadges(user: {
  role: UserRole;
  postCount: number;
  replyCount: number;
  solutionCount: number;
  points: number;
  badges?: string[];
}): string[] {
  const set = new Set<string>(user.badges || []);
  if (user.role === 'admin') set.add('Community Founder');
  if (user.postCount >= 1) set.add('First Topic');
  if (user.replyCount >= 1) set.add('Helpful Voice');
  if (user.solutionCount >= 1) set.add('Problem Solver');
  if (user.points >= 100) set.add('Top Contributor');
  return Array.from(set);
}

export function toPublicUser(user: User): PublicUser {
  const { email: _ignored, ...pub } = user;
  return pub;
}
