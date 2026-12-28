import React from 'react';
import {
  AlertCircle,
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  Hash,
  Layers,
  Lightbulb,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { CommunityAnalytics, formatRelativeTime } from '../types';
import { Avatar } from './Avatar';

export interface AnalyticsViewProps {
  analytics: CommunityAnalytics | null;
  loading: boolean;
  onSelectPost: (postId: string) => void;
  onRefresh: () => void;
}

const STAGE_COLORS: Record<string, string> = {
  submitted: '#64748b',
  under_review: '#b45309',
  planned: '#0369a1',
  in_progress: '#0f766e',
  shipped: '#047857',
  declined: '#94a3b8',
};

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  analytics,
  loading,
  onSelectPost,
  onRefresh,
}) => {
  if (loading && !analytics) {
    return (
      <div className="empty-state">
        <h3>Loading Community Insights...</h3>
        <p style={{ margin: 0, fontSize: 14 }}>
          Calculating resolution rates, ticket deflection, and space activity.
        </p>
      </div>
    );
  }

  if (!analytics) {
    return (
      <div className="empty-state">
        <h3>Insights Unavailable</h3>
        <p style={{ margin: '0 0 14px', fontSize: 14 }}>
          Unable to load analytics right now. Try refreshing.
        </p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRefresh}>
          <RefreshCw size={14} /> Retry
        </button>
      </div>
    );
  }

  const maxIdeaCount = Math.max(1, ...analytics.ideaPipeline.map((stage) => stage.count));
  const maxSpaceActivity = Math.max(
    1,
    ...analytics.spaceBreakdown.map((sp) => sp.postCount + sp.replies)
  );

  return (
    <div className="analytics-view">
      <div className="filter-bar" style={{ marginBottom: 20 }}>
        <div>
          <h2 style={{ fontSize: 20, marginBottom: 3 }}>Community Insights</h2>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-muted)' }}>
            Self-service resolution, ticket deflection, and roadmap momentum across{' '}
            {analytics.totalMembers.toLocaleString()} members.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onRefresh}
          disabled={loading}
        >
          <RefreshCw size={14} /> {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {/* 4 Crisp Editorial KPI Cards */}
      <div className="analytics-kpi-grid">
        <div className="analytics-kpi-card">
          <div className="analytics-kpi-head">
            <span className="analytics-kpi-label">Q&amp;A Resolution Rate</span>
            <CheckCircle2 size={16} style={{ color: 'var(--emerald)' }} />
          </div>
          <div className="analytics-kpi-value">{analytics.resolutionRatePct}%</div>
          <div className="analytics-kpi-sub">
            {analytics.solvedQuestions} of {analytics.totalQuestions} questions solved
          </div>
        </div>

        <div className="analytics-kpi-card">
          <div className="analytics-kpi-head">
            <span className="analytics-kpi-label">Est. Deflected Support Tickets</span>
            <ShieldCheck size={16} style={{ color: 'var(--brand)' }} />
          </div>
          <div className="analytics-kpi-value">
            {analytics.estimatedDeflectedTickets.toLocaleString()}
          </div>
          <div className="analytics-kpi-sub">
            From {analytics.totalViews.toLocaleString()} topic views &amp; solved Q&amp;A
          </div>
        </div>

        <div className="analytics-kpi-card">
          <div className="analytics-kpi-head">
            <span className="analytics-kpi-label">Unanswered Questions</span>
            <AlertCircle
              size={16}
              style={{
                color: analytics.unansweredQuestions > 0 ? 'var(--amber)' : 'var(--emerald)',
              }}
            />
          </div>
          <div className="analytics-kpi-value">{analytics.unansweredQuestions}</div>
          <div className="analytics-kpi-sub">Open questions awaiting first response</div>
        </div>

        <div className="analytics-kpi-card">
          <div className="analytics-kpi-head">
            <span className="analytics-kpi-label">Avg Replies / Topic</span>
            <MessageSquare size={16} style={{ color: 'var(--sky)' }} />
          </div>
          <div className="analytics-kpi-value">{analytics.avgRepliesPerTopic}</div>
          <div className="analytics-kpi-sub">
            {analytics.totalReplies.toLocaleString()} replies across{' '}
            {analytics.totalPosts.toLocaleString()} topics
          </div>
        </div>
      </div>

      {/* Main Two-Column Insights Grid */}
      <div className="analytics-grid">
        {/* Product Idea Pipeline */}
        <section className="analytics-card" aria-label="Product Idea Pipeline">
          <div className="analytics-card-head">
            <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 15.5 }}>
              <Lightbulb size={16} style={{ color: 'var(--amber)' }} /> Product Idea Pipeline
            </h3>
            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Ideas &amp; votes</span>
          </div>

          {analytics.ideaPipeline.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-muted)' }}>
              No product ideas submitted yet.
            </p>
          ) : (
            <div className="analytics-bars">
              {analytics.ideaPipeline.map((stage) => {
                const widthPct = stage.count === 0 ? 0 : Math.max(6, Math.round((stage.count / maxIdeaCount) * 100));
                const fill = STAGE_COLORS[stage.status] || 'var(--brand)';
                return (
                  <div key={stage.status} className="analytics-bar-row">
                    <div className="analytics-bar-meta">
                      <span style={{ fontWeight: 600, color: 'var(--ink-primary)', fontSize: 13.5 }}>
                        {stage.label}
                      </span>
                      <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                        {stage.count} {stage.count === 1 ? 'idea' : 'ideas'} · {stage.votes}{' '}
                        {stage.votes === 1 ? 'vote' : 'votes'}
                      </span>
                    </div>
                    <div className="bar-track">
                      <div
                        className="bar-fill"
                        style={{ width: `${widthPct}%`, backgroundColor: fill }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Space Activity Breakdown */}
        <section className="analytics-card" aria-label="Space Activity Breakdown">
          <div className="analytics-card-head">
            <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 15.5 }}>
              <Layers size={16} style={{ color: 'var(--brand)' }} /> Space Activity Breakdown
            </h3>
            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Posts &amp; replies</span>
          </div>

          {analytics.spaceBreakdown.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-muted)' }}>
              No spaces configured yet.
            </p>
          ) : (
            <div className="analytics-bars">
              {analytics.spaceBreakdown.map((space) => {
                const volume = space.postCount + space.replies;
                const widthPct =
                  volume === 0 ? 0 : Math.max(6, Math.round((volume / maxSpaceActivity) * 100));
                return (
                  <div key={space.id} className="analytics-bar-row">
                    <div className="analytics-bar-meta">
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 7,
                          fontWeight: 600,
                          color: 'var(--ink-primary)',
                          fontSize: 13.5,
                        }}
                      >
                        <span
                          className="space-dot"
                          style={{ backgroundColor: space.accentColor }}
                        />
                        {space.name}
                      </span>
                      <span style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                        {space.postCount} {space.postCount === 1 ? 'post' : 'posts'} ·{' '}
                        {space.replies} {space.replies === 1 ? 'reply' : 'replies'}
                      </span>
                    </div>
                    <div className="bar-track">
                      <div
                        className="bar-fill"
                        style={{ width: `${widthPct}%`, backgroundColor: space.accentColor }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Unanswered SLA Queue */}
      <section className="analytics-card" style={{ marginTop: 16 }} aria-label="Unanswered SLA Queue">
        <div className="analytics-card-head">
          <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 15.5 }}>
            <Clock size={16} style={{ color: 'var(--amber)' }} /> Unanswered SLA Queue
          </h3>
          <span className="badge badge-question">
            {analytics.unansweredQueue.length} open
          </span>
        </div>

        {analytics.unansweredQueue.length === 0 ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              color: 'var(--emerald)',
              fontSize: 13.5,
              fontWeight: 500,
            }}
          >
            <CheckCircle2 size={16} /> All open questions have received at least one reply.
          </div>
        ) : (
          <div className="sla-queue">
            {analytics.unansweredQueue.map((post) => (
              <div key={post.id} className="admin-row">
                <div style={{ minWidth: 0, flex: 1 }}>
                  <button
                    type="button"
                    className="topic-title-btn"
                    style={{ fontSize: 14.5, marginBottom: 3 }}
                    onClick={() => onSelectPost(post.id)}
                  >
                    {post.title}
                  </button>
                  <div className="topic-meta">
                    <span>Asked by {post.authorName}</span>
                    <span>· {post.upvoteCount} upvotes</span>
                    <span>· {post.viewCount} views</span>
                  </div>
                </div>
                <span
                  className="badge badge-idea"
                  style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
                >
                  {formatRelativeTime(post.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Bottom Two-Column Grid: Trending Tags + Top Problem Solvers */}
      <div className="analytics-grid" style={{ marginTop: 16 }}>
        {/* Trending Tags */}
        <section className="analytics-card" aria-label="Trending Tags">
          <div className="analytics-card-head">
            <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 15.5 }}>
              <Hash size={16} style={{ color: 'var(--teal)' }} /> Trending Tags
            </h3>
            <BarChart3 size={15} style={{ color: 'var(--ink-muted)' }} />
          </div>

          {analytics.trendingTags.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-muted)' }}>
              No tags used yet.
            </p>
          ) : (
            <div className="pill-group">
              {analytics.trendingTags.map((item) => (
                <span
                  key={item.tag}
                  className="tag-chip"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 10px',
                    fontSize: 12.5,
                  }}
                >
                  <span>#{item.tag}</span>
                  <strong style={{ color: 'var(--ink-primary)' }}>{item.count}</strong>
                </span>
              ))}
            </div>
          )}
        </section>

        {/* Top Problem Solvers */}
        <section className="analytics-card" aria-label="Top Problem Solvers">
          <div className="analytics-card-head">
            <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 15.5 }}>
              <Award size={16} style={{ color: 'var(--emerald)' }} /> Top Problem Solvers
            </h3>
            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>Accepted solutions</span>
          </div>

          {analytics.topSolvers.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-muted)' }}>
              Accepted solutions will highlight your top contributors here.
            </p>
          ) : (
            <div>
              {analytics.topSolvers.map((solver) => (
                <div key={solver.uid} className="mini-leader">
                  <div className="mini-leader-left">
                    <Avatar name={solver.displayName} src={solver.photoURL} size={32} />
                    <div style={{ minWidth: 0 }}>
                      <div className="mini-leader-name">{solver.displayName}</div>
                      <div className="mini-leader-rank">
                        {solver.rank}
                        {solver.company ? ` · ${solver.company}` : ''}
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div className="mini-leader-pts" style={{ color: 'var(--emerald)' }}>
                      {solver.solutionCount}{' '}
                      {solver.solutionCount === 1 ? 'solution' : 'solutions'}
                    </div>
                    <div className="mini-leader-rank">{solver.points} pts</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
