import {
  Category,
  CommunityExport,
  IdeaStatus,
  Post,
  PostFilters,
  PostStatus,
  PostType,
  Reply,
  User,
  UserRole,
  VoteTargetType,
} from '../types';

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

  // Portability Export
  exportAllData(): Promise<CommunityExport>;
}
