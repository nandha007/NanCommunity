import { auth } from './firebase';
import {
  Category,
  CommunityAnalytics,
  CommunitySettings,
  IdeaStatus,
  NotificationItem,
  Post,
  PostStatus,
  PostType,
  Reply,
  UserProfile,
  UserRole,
} from '../types';

async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = await authHeaders();
  const res = await fetch(url, {
    ...options,
    headers: {
      ...headers,
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getMe: () =>
    apiFetch<{
      user: UserProfile;
      votes: string[];
      bookmarks: string[];
      subscriptions: string[];
    }>('/api/me'),

  updateProfile: (patch: { displayName?: string; bio?: string; company?: string }) =>
    apiFetch<{ user: UserProfile }>('/api/me', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  listCategories: () => apiFetch<{ categories: Category[] }>('/api/categories'),

  createCategory: (input: {
    name: string;
    description: string;
    accentColor: string;
    defaultPostType: PostType;
  }) =>
    apiFetch<{ category: Category }>('/api/categories', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  listPosts: (params: {
    type?: PostType;
    categoryId?: string;
    status?: string;
    ideaStatus?: string;
    search?: string;
    sort?: string;
    saved?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (params.type) qs.set('type', params.type);
    if (params.categoryId) qs.set('categoryId', params.categoryId);
    if (params.status) qs.set('status', params.status);
    if (params.ideaStatus) qs.set('ideaStatus', params.ideaStatus);
    if (params.search) qs.set('search', params.search);
    if (params.sort) qs.set('sort', params.sort);
    if (params.saved) qs.set('saved', 'true');
    const query = qs.toString();
    return apiFetch<{ posts: Post[] }>(`/api/posts${query ? `?${query}` : ''}`);
  },

  getPostDetail: (id: string) =>
    apiFetch<{ post: Post; replies: Reply[] }>(`/api/posts/${encodeURIComponent(id)}`),

  createPost: (input: {
    type: PostType;
    categoryId: string;
    title: string;
    body: string;
    tags: string[];
  }) =>
    apiFetch<{ post: Post }>('/api/posts', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  updatePost: (
    id: string,
    patch: {
      title?: string;
      body?: string;
      status?: PostStatus;
      ideaStatus?: IdeaStatus;
      isPinned?: boolean;
    }
  ) =>
    apiFetch<{ post: Post }>(`/api/posts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deletePost: (id: string) =>
    apiFetch<{ deleted: boolean }>(`/api/posts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  createReply: (postId: string, body: string) =>
    apiFetch<{ reply: Reply }>(`/api/posts/${encodeURIComponent(postId)}/replies`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),

  deleteReply: (replyId: string) =>
    apiFetch<{ deleted: boolean }>(`/api/replies/${encodeURIComponent(replyId)}`, {
      method: 'DELETE',
    }),

  setAcceptedReply: (postId: string, replyId: string | null) =>
    apiFetch<{ post: Post; replies: Reply[] }>(`/api/posts/${encodeURIComponent(postId)}/accept`, {
      method: 'POST',
      body: JSON.stringify({ replyId }),
    }),

  toggleVote: (targetType: 'post' | 'reply', targetId: string) =>
    apiFetch<{ voted: boolean; upvoteCount: number }>('/api/votes', {
      method: 'POST',
      body: JSON.stringify({ targetType, targetId }),
    }),

  toggleBookmark: (postId: string) =>
    apiFetch<{ bookmarked: boolean }>('/api/bookmarks', {
      method: 'POST',
      body: JSON.stringify({ postId }),
    }),

  listMembers: () => apiFetch<{ members: UserProfile[] }>('/api/members'),

  updateMemberRole: (uid: string, role: UserRole) =>
    apiFetch<{ member: UserProfile }>(`/api/admin/users/${encodeURIComponent(uid)}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),

  downloadExport: async (format: 'json' | 'sql') => {
    const headers = await authHeaders();
    const res = await fetch(`/api/admin/export?format=${format}`, { headers });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Export failed.');
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nancommunity-export-${new Date().toISOString().slice(0, 10)}.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  listNotifications: () =>
    apiFetch<{ notifications: NotificationItem[] }>('/api/notifications'),

  markNotificationRead: (id: string) =>
    apiFetch<{ read: boolean }>(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'POST',
    }),

  markAllNotificationsRead: () =>
    apiFetch<{ read: boolean }>('/api/notifications/read-all', {
      method: 'POST',
    }),

  toggleSpaceSubscription: (categoryId: string) =>
    apiFetch<{ subscribed: boolean }>('/api/subscriptions', {
      method: 'POST',
      body: JSON.stringify({ categoryId }),
    }),

  getSettings: () =>
    apiFetch<{ settings: CommunitySettings }>('/api/settings'),

  getAdminSettings: () =>
    apiFetch<{ settings: CommunitySettings }>('/api/admin/settings'),

  updateAdminSettings: (patch: Partial<CommunitySettings>) =>
    apiFetch<{ settings: CommunitySettings }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  getAnalytics: () =>
    apiFetch<{ analytics: CommunityAnalytics }>('/api/analytics'),

  escalatePost: (postId: string, note?: string) =>
    apiFetch<{ escalated: boolean; webhookDispatched: boolean; summary: string }>(
      `/api/posts/${encodeURIComponent(postId)}/escalate`,
      {
        method: 'POST',
        body: JSON.stringify({ note }),
      }
    ),
};
