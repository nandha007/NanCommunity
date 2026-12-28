import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  ChevronUp,
  LifeBuoy,
  Lock,
  Pin,
  Send,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  Category,
  formatRelativeTime,
  IDEA_STATUS_LABELS,
  IdeaStatus,
  Post,
  Reply,
  UserProfile,
} from '../types';
import { api } from '../lib/api';
import { Avatar } from './Avatar';
import { MarkdownRenderer } from './MarkdownRenderer';
import { MarkdownToolbar } from './MarkdownToolbar';

interface TopicDetailModalProps {
  postId: string;
  categories: Category[];
  currentUser: UserProfile | null;
  votedKeys: Set<string>;
  bookmarkedIds: Set<string>;
  onClose: () => void;
  onPostUpdated: (post: Post) => void;
  onPostDeleted: (postId: string) => void;
  onToggleVote: (targetType: 'post' | 'reply', targetId: string) => Promise<number | null>;
  onToggleBookmark: (postId: string) => Promise<void>;
  ensureSignedIn: () => Promise<boolean>;
  onEscalate?: (postId: string) => Promise<{ escalated: boolean; webhookDispatched: boolean; summary: string } | null>;
}

export const TopicDetailModal: React.FC<TopicDetailModalProps> = ({
  postId,
  categories,
  currentUser,
  votedKeys,
  bookmarkedIds,
  onClose,
  onPostUpdated,
  onPostDeleted,
  onToggleVote,
  onToggleBookmark,
  ensureSignedIn,
  onEscalate,
}) => {
  const [post, setPost] = useState<Post | null>(null);
  const [replies, setReplies] = useState<Reply[]>([]);
  const [loading, setLoading] = useState(true);
  const [replyText, setReplyText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [escalating, setEscalating] = useState(false);
  const [escalationNotice, setEscalationNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setEscalationNotice(null);
    api
      .getPostDetail(postId)
      .then((data) => {
        if (!active) return;
        setPost(data.post);
        setReplies(data.replies);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load topic.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [postId]);

  const isStaff = currentUser?.role === 'admin' || currentUser?.role === 'moderator';
  const isOwner = Boolean(currentUser && post && currentUser.uid === post.authorId);
  const canAcceptAnswer = Boolean(post && post.type === 'question' && (isOwner || isStaff));
  const categoryName = categories.find((c) => c.id === post?.categoryId)?.name || 'General';

  const handleReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!post || !replyText.trim()) return;
    setError(null);
    setSubmitting(true);
    try {
      const signedIn = await ensureSignedIn();
      if (!signedIn) {
        setSubmitting(false);
        return;
      }
      const { reply } = await api.createReply(post.id, replyText);
      setReplies((prev) => [...prev, reply]);
      const updated = { ...post, replyCount: post.replyCount + 1, updatedAt: reply.createdAt };
      setPost(updated);
      onPostUpdated(updated);
      setReplyText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post reply.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAccept = async (replyId: string | null) => {
    if (!post) return;
    try {
      const data = await api.setAcceptedReply(post.id, replyId);
      setPost(data.post);
      setReplies(data.replies);
      onPostUpdated(data.post);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update solution.');
    }
  };

  const handleStaffPatch = async (patch: {
    isPinned?: boolean;
    status?: 'open' | 'closed';
    ideaStatus?: IdeaStatus;
  }) => {
    if (!post) return;
    try {
      const { post: updated } = await api.updatePost(post.id, patch);
      setPost(updated);
      onPostUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update topic.');
    }
  };

  const handleDeletePost = async () => {
    if (!post || !window.confirm('Delete this topic and all its replies?')) return;
    try {
      await api.deletePost(post.id);
      onPostDeleted(post.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete topic.');
    }
  };

  const handleDeleteReply = async (replyId: string) => {
    if (!post || !window.confirm('Delete this reply?')) return;
    try {
      await api.deleteReply(replyId);
      setReplies((prev) => prev.filter((r) => r.id !== replyId));
      const updated = {
        ...post,
        replyCount: Math.max(0, post.replyCount - 1),
        acceptedReplyId: post.acceptedReplyId === replyId ? '' : post.acceptedReplyId,
        status: post.acceptedReplyId === replyId ? 'open' : post.status,
      };
      setPost(updated);
      onPostUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete reply.');
    }
  };

  const handleVotePost = async () => {
    if (!post) return;
    const count = await onToggleVote('post', post.id);
    if (count !== null) {
      const updated = { ...post, upvoteCount: count };
      setPost(updated);
      onPostUpdated(updated);
    }
  };

  const handleVoteReply = async (replyId: string) => {
    const count = await onToggleVote('reply', replyId);
    if (count !== null) {
      setReplies((prev) =>
        prev.map((r) => (r.id === replyId ? { ...r, upvoteCount: count } : r))
      );
    }
  };

  const handleEscalate = async () => {
    if (!post || !onEscalate || escalating) return;
    setError(null);
    setEscalationNotice(null);
    setEscalating(true);
    try {
      const result = await onEscalate(post.id);
      if (!result) return;

      let copied = false;
      if (result.summary) {
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(result.summary);
            copied = true;
          }
        } catch {
          copied = false;
        }
      }

      if (result.webhookDispatched && copied) {
        setEscalationNotice(
          'Escalated to Support: webhook dispatched and ticket summary copied to clipboard.'
        );
      } else if (result.webhookDispatched) {
        setEscalationNotice('Escalated to Support: webhook dispatched to your support endpoint.');
      } else if (copied) {
        setEscalationNotice(
          'Escalated to Support: ticket summary copied to clipboard (no webhook configured).'
        );
      } else {
        setEscalationNotice('Escalated to Support: escalation logged.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to escalate topic to support.');
    } finally {
      setEscalating(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Topic details">
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="topic-badges" style={{ marginBottom: 0 }}>
            {post && <span className={`badge badge-${post.type}`}>{post.type}</span>}
            <span className="badge badge-discussion">{categoryName}</span>
            {post?.status === 'solved' && (
              <span className="badge badge-solved">
                <CheckCircle2 size={12} /> Solved
              </span>
            )}
            {post?.ideaStatus && (
              <span className={`badge badge-roadmap ${post.ideaStatus}`}>
                {IDEA_STATUS_LABELS[post.ideaStatus]}
              </span>
            )}
          </div>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {loading && <p style={{ color: 'var(--ink-muted)' }}>Loading conversation...</p>}
          {error && (
            <div className="notice-box error" style={{ marginBottom: 16 }} role="alert">
              {error}
            </div>
          )}

          {post && !loading && (
            <>
              <div className="detail-post-layout">
                <div className="detail-vote-desktop">
                  <button
                    className={`vote-btn ${votedKeys.has(`post:${post.id}`) ? 'voted' : ''}`}
                    onClick={handleVotePost}
                    aria-label="Upvote topic"
                  >
                    <ChevronUp size={18} />
                    <span>{post.upvoteCount}</span>
                  </button>
                </div>

                <div className="detail-post-content">
                  <h2 className="detail-title">{post.title}</h2>
                  <div className="detail-meta-row">
                    <div className="detail-author-info">
                      <Avatar name={post.authorName} src={post.authorAvatar} size={28} />
                      <div className="detail-author-text">
                        <strong style={{ color: 'var(--ink-primary)' }}>{post.authorName}</strong>
                        <span className="detail-submeta">
                          <span>{post.authorRank}</span>
                          <span>{formatRelativeTime(post.createdAt)}</span>
                          <span>{post.viewCount} views</span>
                        </span>
                      </div>
                    </div>

                    <div className="detail-quick-actions">
                      <button
                        className={`btn btn-secondary btn-sm detail-vote-mobile ${
                          votedKeys.has(`post:${post.id}`) ? 'is-voted' : ''
                        }`}
                        onClick={handleVotePost}
                        aria-label="Upvote topic"
                      >
                        <ChevronUp size={15} />
                        <span>{post.upvoteCount}</span>
                      </button>
                      <button
                        className={`bookmark-btn touch-target ${
                          bookmarkedIds.has(post.id) ? 'saved' : ''
                        }`}
                        onClick={() => onToggleBookmark(post.id)}
                        aria-label={bookmarkedIds.has(post.id) ? 'Remove bookmark' : 'Save bookmark'}
                        title={bookmarkedIds.has(post.id) ? 'Remove bookmark' : 'Save bookmark'}
                      >
                        <Bookmark
                          size={17}
                          fill={bookmarkedIds.has(post.id) ? 'currentColor' : 'none'}
                        />
                      </button>
                    </div>
                  </div>

                  <MarkdownRenderer content={post.body} />

                  {post.tags.length > 0 && (
                    <div className="pill-group" style={{ marginTop: 14, flexWrap: 'wrap' }}>
                      {post.tags.map((t) => (
                        <span key={t} className="tag-chip">
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {(isStaff || isOwner) && (
                <div className="staff-bar">
                  {isStaff && (
                    <>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() => handleStaffPatch({ isPinned: !post.isPinned })}
                      >
                        <Pin size={14} /> {post.isPinned ? 'Unpin' : 'Pin'}
                      </button>
                      <button
                        className="btn btn-secondary btn-sm"
                        onClick={() =>
                          handleStaffPatch({ status: post.status === 'closed' ? 'open' : 'closed' })
                        }
                      >
                        {post.status === 'closed' ? (
                          <>
                            <Unlock size={14} /> Reopen
                          </>
                        ) : (
                          <>
                            <Lock size={14} /> Close
                          </>
                        )}
                      </button>
                      {post.type === 'idea' && (
                        <select
                          aria-label="Roadmap status"
                          className="sort-select"
                          value={post.ideaStatus || 'submitted'}
                          onChange={(e) =>
                            handleStaffPatch({ ideaStatus: e.target.value as IdeaStatus })
                          }
                        >
                          {Object.entries(IDEA_STATUS_LABELS).map(([k, lbl]) => (
                            <option key={k} value={k}>
                              Roadmap: {lbl}
                            </option>
                          ))}
                        </select>
                      )}
                      {post.type === 'question' && post.status !== 'solved' && onEscalate && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={handleEscalate}
                          disabled={escalating}
                        >
                          <LifeBuoy size={14} />{' '}
                          {escalating ? 'Escalating...' : 'Escalate to Support'}
                        </button>
                      )}
                    </>
                  )}
                  <button
                    className="btn btn-danger btn-sm"
                    style={{ marginLeft: 'auto' }}
                    onClick={handleDeletePost}
                  >
                    <Trash2 size={14} /> Delete Topic
                  </button>
                </div>
              )}

              {escalationNotice && (
                <div
                  className="notice-box"
                  role="status"
                  style={{
                    marginBottom: 16,
                    background: 'var(--emerald-soft)',
                    borderColor: 'var(--emerald-border)',
                    color: 'var(--emerald)',
                  }}
                >
                  <span>{escalationNotice}</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setEscalationNotice(null)}
                    aria-label="Dismiss escalation notice"
                    style={{ color: 'inherit', padding: '2px 6px' }}
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              <div style={{ marginTop: 26 }}>
                <h3 style={{ fontSize: 16, marginBottom: 14 }}>
                  {replies.length} {replies.length === 1 ? 'Reply' : 'Replies'}
                </h3>

                {replies.length === 0 && (
                  <p style={{ color: 'var(--ink-muted)', fontSize: 14 }}>
                    No replies yet. Be the first to share an answer or perspective.
                  </p>
                )}

                {replies.map((reply) => {
                  const canDeleteReply =
                    isStaff || (currentUser && currentUser.uid === reply.authorId);
                  return (
                    <div
                      key={reply.id}
                      className={`reply-card ${reply.isAccepted ? 'accepted' : ''}`}
                    >
                      <div className="reply-head">
                        <div className="detail-author-info">
                          <Avatar name={reply.authorName} src={reply.authorAvatar} size={26} />
                          <div className="detail-author-text">
                            <strong style={{ color: 'var(--ink-primary)', fontSize: 13.5 }}>
                              {reply.authorName}
                            </strong>
                            <span className="detail-submeta">
                              <span>{reply.authorRank}</span>
                              <span>{formatRelativeTime(reply.createdAt)}</span>
                            </span>
                          </div>
                        </div>
                        {reply.isAccepted && (
                          <span className="badge badge-solved">
                            <CheckCircle2 size={12} /> Accepted Solution
                          </span>
                        )}
                      </div>

                      <div style={{ fontSize: 14.5 }}>
                        <MarkdownRenderer content={reply.body} />
                      </div>

                      <div className="reply-actions">
                        <button
                          className={`btn btn-secondary btn-sm ${
                            votedKeys.has(`reply:${reply.id}`) ? 'voted' : ''
                          }`}
                          style={
                            votedKeys.has(`reply:${reply.id}`)
                              ? {
                                  borderColor: 'var(--brand)',
                                  background: 'var(--brand-soft)',
                                  color: 'var(--brand)',
                                }
                              : undefined
                          }
                          onClick={() => handleVoteReply(reply.id)}
                        >
                          <ChevronUp size={14} /> Helpful ({reply.upvoteCount})
                        </button>

                        {canAcceptAnswer && (
                          <button
                            className="btn btn-secondary btn-sm"
                            onClick={() => handleAccept(reply.isAccepted ? null : reply.id)}
                          >
                            <CheckCircle2 size={14} />{' '}
                            {reply.isAccepted ? 'Unmark Solution' : 'Mark as Solution'}
                          </button>
                        )}

                        {canDeleteReply && (
                          <button
                            className="btn btn-ghost btn-sm"
                            style={{ marginLeft: 'auto', color: 'var(--danger)' }}
                            onClick={() => handleDeleteReply(reply.id)}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {post.status !== 'closed' ? (
                  <form onSubmit={handleReplySubmit} style={{ marginTop: 18 }}>
                    <div className="field" style={{ marginBottom: 10 }}>
                      <label htmlFor="reply-box">Add your reply</label>
                      <MarkdownToolbar
                        id="reply-box"
                        minHeight={96}
                        placeholder="Write a helpful answer, workaround, or follow-up question..."
                        value={replyText}
                        onChange={setReplyText}
                        required
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button type="submit" className="btn btn-primary" disabled={submitting}>
                        <Send size={14} /> {submitting ? 'Posting...' : 'Post Reply'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <p style={{ color: 'var(--ink-muted)', fontSize: 13.5, marginTop: 14 }}>
                    This topic is closed to new replies.
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
