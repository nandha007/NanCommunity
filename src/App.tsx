import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Award,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Eye,
  HelpCircle,
  Home,
  Lightbulb,
  LogOut,
  MessageSquare,
  Pin,
  Plus,
  Search,
  Settings,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import {
  Category,
  formatRelativeTime,
  IDEA_STATUS_LABELS,
  IdeaStatus,
  NavSection,
  Post,
  PostType,
  UserProfile,
} from './types';
import { api } from './lib/api';
import {
  auth,
  getStandaloneAuthUrl,
  isEmbeddedPreview,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import { Avatar } from './components/Avatar';
import { NewTopicModal } from './components/NewTopicModal';
import { TopicDetailModal } from './components/TopicDetailModal';
import { AdminModal } from './components/AdminModal';

export const App: React.FC = () => {
  const [section, setSection] = useState<NavSection>('home');
  const [categories, setCategories] = useState<Category[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [quickFilter, setQuickFilter] = useState<'all' | 'unanswered' | 'solved' | 'saved'>('all');
  const [ideaFilter, setIdeaFilter] = useState<IdeaStatus>('');
  const [sortBy, setSortBy] = useState<'latest' | 'top' | 'active'>('latest');
  const [searchQuery, setSearchQuery] = useState('');

  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [votedKeys, setVotedKeys] = useState<Set<string>>(new Set());
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());
  const [authNotice, setAuthNotice] = useState<{ text: string; showBrowserLink?: boolean } | null>(
    null
  );
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [showNewModal, setShowNewModal] = useState(false);
  const [activePostId, setActivePostId] = useState<string | null>(null);
  const [adminTab, setAdminTab] = useState<'profile' | 'spaces' | 'members' | 'export' | null>(
    null
  );

  const searchRef = useRef<HTMLInputElement>(null);

  const loadAccountState = useCallback(async () => {
    try {
      const data = await api.getMe();
      setCurrentUser(data.user);
      setVotedKeys(new Set(data.votes));
      setBookmarkedIds(new Set(data.bookmarks));
    } catch (err) {
      console.error('Failed to sync member profile:', err);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      if (fbUser) {
        loadAccountState();
      } else {
        setCurrentUser(null);
        setVotedKeys(new Set());
        setBookmarkedIds(new Set());
      }
    });
    return () => unsub();
  }, [loadAccountState]);

  const loadCommunityData = useCallback(async () => {
    setLoading(true);
    setErrorBanner(null);
    try {
      const [catRes, memRes] = await Promise.all([api.listCategories(), api.listMembers()]);
      setCategories(catRes.categories);
      setMembers(memRes.members);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to load community data.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadPosts = useCallback(async () => {
    try {
      const typeFilter: PostType | undefined =
        section === 'qa'
          ? 'question'
          : section === 'ideas'
          ? 'idea'
          : section === 'kb'
          ? 'article'
          : undefined;

      const { posts: fetched } = await api.listPosts({
        type: typeFilter,
        categoryId: section === 'home' ? selectedCategory || undefined : undefined,
        status:
          quickFilter === 'unanswered' || quickFilter === 'solved' ? quickFilter : undefined,
        ideaStatus: section === 'ideas' && ideaFilter ? ideaFilter : undefined,
        search: searchQuery.trim() || undefined,
        sort: section === 'ideas' && sortBy === 'latest' ? 'top' : sortBy,
        saved: quickFilter === 'saved',
      });
      setPosts(fetched);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to load topics.');
    }
  }, [section, selectedCategory, quickFilter, ideaFilter, searchQuery, sortBy]);

  useEffect(() => {
    loadCommunityData();
  }, [loadCommunityData]);

  useEffect(() => {
    if (section !== 'members') {
      loadPosts();
    }
  }, [section, loadPosts]);

  // Keyboard shortcut `/` focuses search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const ensureSignedIn = useCallback(async (): Promise<boolean> => {
    if (auth.currentUser) return true;
    setAuthNotice(null);
    const res = await signInWithGoogle();
    if (res.user) {
      await loadAccountState();
      return true;
    }
    if (res.needsStandaloneBrowser || res.errorMessage) {
      setAuthNotice({
        text: res.errorMessage || 'Please sign in with Google to continue.',
        showBrowserLink: Boolean(res.needsStandaloneBrowser || isEmbeddedPreview()),
      });
    }
    return false;
  }, [loadAccountState]);

  const handleToggleVote = async (
    targetType: 'post' | 'reply',
    targetId: string
  ): Promise<number | null> => {
    const ok = await ensureSignedIn();
    if (!ok) return null;
    try {
      const res = await api.toggleVote(targetType, targetId);
      const key = `${targetType}:${targetId}`;
      setVotedKeys((prev) => {
        const next = new Set(prev);
        if (res.voted) next.add(key);
        else next.delete(key);
        return next;
      });
      if (targetType === 'post') {
        setPosts((prev) =>
          prev.map((p) => (p.id === targetId ? { ...p, upvoteCount: res.upvoteCount } : p))
        );
      }
      return res.upvoteCount;
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to record vote.');
      return null;
    }
  };

  const handleToggleBookmark = async (postId: string) => {
    const ok = await ensureSignedIn();
    if (!ok) return;
    try {
      const res = await api.toggleBookmark(postId);
      setBookmarkedIds((prev) => {
        const next = new Set(prev);
        if (res.bookmarked) next.add(postId);
        else next.delete(postId);
        return next;
      });
      if (quickFilter === 'saved' && !res.bookmarked) {
        setPosts((prev) => prev.filter((p) => p.id !== postId));
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to update bookmark.');
    }
  };

  const handleSignOut = async () => {
    setMenuOpen(false);
    await signOutUser();
  };

  const categoryMap = useMemo(() => {
    const map = new Map<string, Category>();
    categories.forEach((c) => map.set(c.id, c));
    return map;
  }, [categories]);

  const stats = useMemo(() => {
    const totalTopics = categories.reduce((sum, c) => sum + c.postCount, 0) || posts.length;
    const solvedCount = posts.filter((p) => p.status === 'solved').length;
    return { totalTopics, solvedCount, membersCount: members.length };
  }, [categories, posts, members]);

  const defaultNewType: PostType =
    section === 'ideas'
      ? 'idea'
      : section === 'kb'
      ? 'article'
      : section === 'qa'
      ? 'question'
      : categoryMap.get(selectedCategory)?.defaultPostType || 'question';

  const navItems: { id: NavSection; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: 'Community', icon: <Home size={16} /> },
    { id: 'qa', label: 'Q&A', icon: <HelpCircle size={16} /> },
    { id: 'ideas', label: 'Ideas', icon: <Lightbulb size={16} /> },
    { id: 'kb', label: 'Knowledge Base', icon: <BookOpen size={16} /> },
    { id: 'members', label: 'Members', icon: <Users size={16} /> },
  ];

  const heroCopy: Record<NavSection, { title: string; subtitle: string }> = {
    home: {
      title: 'Welcome to NanCommunity',
      subtitle:
        'Find verified answers, vote on upcoming product ideas, and learn proven workflows from fellow customers.',
    },
    qa: {
      title: 'Questions & Verified Answers',
      subtitle:
        'Ask technical questions and explore solved discussions verified by product experts and peers.',
    },
    ideas: {
      title: 'Product Ideas & Roadmap',
      subtitle:
        'Shape what we build next. Submit new ideas, upvote customer priorities, and follow live delivery status.',
    },
    kb: {
      title: 'Knowledge Base',
      subtitle:
        'Step-by-step setup guides, administration playbooks, and customer reference documentation.',
    },
    members: {
      title: 'Community Leaderboard',
      subtitle:
        'Recognizing our most helpful customers, problem solvers, and contributors across NanCommunity.',
    },
  };

  return (
    <div>
      {/* Top Navigation */}
      <header className="topbar">
        <div className="topbar-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
            <button
              className="brand-btn"
              onClick={() => {
                setSection('home');
                setSelectedCategory('');
                setQuickFilter('all');
              }}
            >
              <span className="brand-mark">N</span>
              <span className="brand-name">NanCommunity</span>
            </button>

            <nav className="nav-tabs" aria-label="Main navigation">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  className={`nav-tab ${section === item.id ? 'active' : ''}`}
                  onClick={() => {
                    setSection(item.id);
                    setQuickFilter('all');
                  }}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>
          </div>

          <div className="topbar-actions">
            <button
              id="btn-new-topic"
              className="btn btn-primary btn-sm"
              onClick={() => setShowNewModal(true)}
            >
              <Plus size={15} /> New Topic
            </button>

            {currentUser ? (
              <div className="user-menu-wrap">
                <button
                  className="user-pill"
                  onClick={() => setMenuOpen((o) => !o)}
                  aria-expanded={menuOpen}
                >
                  <Avatar name={currentUser.displayName} src={currentUser.photoURL} size={26} />
                  <span style={{ maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {currentUser.displayName}
                  </span>
                  <ChevronDown size={14} />
                </button>

                {menuOpen && (
                  <div className="user-dropdown" onMouseLeave={() => setMenuOpen(false)}>
                    <div className="dropdown-header">
                      <div className="dropdown-name">{currentUser.displayName}</div>
                      <div className="dropdown-meta">
                        {currentUser.rank} · {currentUser.points} pts · {currentUser.role}
                      </div>
                    </div>
                    <button
                      className="dropdown-item"
                      onClick={() => {
                        setMenuOpen(false);
                        setAdminTab('profile');
                      }}
                    >
                      <UserIcon size={15} /> My Profile
                    </button>
                    <button
                      className="dropdown-item"
                      onClick={() => {
                        setMenuOpen(false);
                        setSection('home');
                        setSelectedCategory('');
                        setQuickFilter('saved');
                      }}
                    >
                      <Bookmark size={15} /> Saved Bookmarks ({bookmarkedIds.size})
                    </button>
                    {currentUser.role === 'admin' && (
                      <>
                        <button
                          className="dropdown-item"
                          onClick={() => {
                            setMenuOpen(false);
                            setAdminTab('spaces');
                          }}
                        >
                          <Settings size={15} /> Admin Panel
                        </button>
                        <button
                          className="dropdown-item"
                          onClick={() => {
                            setMenuOpen(false);
                            setAdminTab('export');
                          }}
                        >
                          <Download size={15} /> Export Data (SQL / JSON)
                        </button>
                      </>
                    )}
                    <button className="dropdown-item" onClick={handleSignOut}>
                      <LogOut size={15} /> Sign Out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                id="btn-sign-in"
                className="btn btn-secondary btn-sm"
                onClick={ensureSignedIn}
              >
                Sign in with Google
              </button>
            )}
          </div>
        </div>

        {/* Mobile navigation strip */}
        <nav className="mobile-nav" aria-label="Mobile navigation">
          {navItems.map((item) => (
            <button
              key={item.id}
              className={`nav-tab ${section === item.id ? 'active' : ''}`}
              onClick={() => {
                setSection(item.id);
                setQuickFilter('all');
              }}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      </header>

      {/* Auth / Error Banners */}
      {authNotice && (
        <div className="notice-banner" role="alert">
          <div className="notice-box">
            <span>{authNotice.text}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {authNotice.showBrowserLink && (
                <a
                  href={getStandaloneAuthUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary btn-sm"
                >
                  Open in Browser to Sign In <ExternalLink size={13} />
                </a>
              )}
              <button
                className="btn btn-ghost btn-sm"
                onClick={() => setAuthNotice(null)}
                aria-label="Dismiss"
              >
                <X size={15} />
              </button>
            </div>
          </div>
        </div>
      )}

      {errorBanner && (
        <div className="notice-banner" role="alert">
          <div className="notice-box error">
            <span>{errorBanner}</span>
            <button className="btn btn-ghost btn-sm" onClick={() => setErrorBanner(null)}>
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      {/* Hero Section */}
      <section className="hero-strip">
        <div className="hero-inner">
          <div>
            <h1 className="hero-title">{heroCopy[section].title}</h1>
            <p className="hero-subtitle">{heroCopy[section].subtitle}</p>

            {section !== 'members' && (
              <div className="search-wrap">
                <Search size={17} className="search-icon" />
                <input
                  ref={searchRef}
                  id="community-search"
                  className="search-input"
                  placeholder="Search questions, product ideas, guides, or tags... (Press /)"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button
                    className="search-clear"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="hero-stats">
            <div className="stat-chip">
              <div className="stat-value">{stats.totalTopics}</div>
              <div className="stat-label">Topics</div>
            </div>
            <div className="stat-chip">
              <div className="stat-value">{categories.length}</div>
              <div className="stat-label">Spaces</div>
            </div>
            <div className="stat-chip">
              <div className="stat-value">{stats.membersCount}</div>
              <div className="stat-label">Members</div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <main className={`main-shell ${section !== 'home' ? 'single-col' : ''}`}>
        {/* Left Sidebar on Home */}
        {section === 'home' && (
          <aside className="sidebar">
            <div className="sidebar-heading">Spaces</div>
            <div className="space-list">
              <button
                className={`space-item ${selectedCategory === '' ? 'active' : ''}`}
                onClick={() => setSelectedCategory('')}
              >
                <span className="space-left">
                  <span className="space-dot" style={{ background: '#1D4ED8' }} />
                  <span className="space-name">All Spaces</span>
                </span>
                <span className="space-count">{stats.totalTopics}</span>
              </button>

              {categories.map((cat) => (
                <button
                  key={cat.id}
                  className={`space-item ${selectedCategory === cat.id ? 'active' : ''}`}
                  onClick={() => setSelectedCategory(cat.id)}
                >
                  <span className="space-left">
                    <span className="space-dot" style={{ background: cat.accentColor }} />
                    <span className="space-name">{cat.name}</span>
                  </span>
                  <span className="space-count">{cat.postCount}</span>
                </button>
              ))}
            </div>

            {members.length > 0 && (
              <div className="sidebar-card">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 10,
                  }}
                >
                  <h3 style={{ margin: 0 }}>Top Contributors</h3>
                  <button
                    className="btn btn-ghost btn-sm"
                    style={{ padding: '2px 6px', fontSize: 12 }}
                    onClick={() => setSection('members')}
                  >
                    View all
                  </button>
                </div>
                {members.slice(0, 4).map((m) => (
                  <div key={m.uid} className="mini-leader">
                    <div className="mini-leader-left">
                      <Avatar name={m.displayName} src={m.photoURL} size={28} />
                      <div style={{ minWidth: 0 }}>
                        <div className="mini-leader-name">{m.displayName}</div>
                        <div className="mini-leader-rank">{m.rank}</div>
                      </div>
                    </div>
                    <span className="mini-leader-pts">{m.points} pts</span>
                  </div>
                ))}
              </div>
            )}
          </aside>
        )}

        {/* Primary Panel */}
        <div>
          {/* Members Leaderboard View */}
          {section === 'members' ? (
            <div className="members-grid">
              {members.map((m, idx) => (
                <article key={m.uid} className="member-card">
                  <div className="member-top">
                    <Avatar name={m.displayName} src={m.photoURL} size={44} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <strong style={{ fontSize: 15.5 }}>{m.displayName}</strong>
                        {idx < 3 && (
                          <span className="badge badge-pinned">
                            <Award size={11} /> #{idx + 1}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
                        {m.rank}
                        {m.company ? ` · ${m.company}` : ''}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontWeight: 700, color: 'var(--brand)', fontSize: 16 }}>
                        {m.points}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--ink-muted)' }}>points</div>
                    </div>
                  </div>

                  <p className="member-bio">
                    {m.bio || 'Active member of the NanCommunity customer network.'}
                  </p>

                  <div className="member-metrics">
                    <div>
                      <div className="member-metric-val">{m.postCount}</div>
                      <div className="member-metric-lbl">Topics</div>
                    </div>
                    <div>
                      <div className="member-metric-val">{m.replyCount}</div>
                      <div className="member-metric-lbl">Replies</div>
                    </div>
                    <div>
                      <div className="member-metric-val">{m.solutionCount}</div>
                      <div className="member-metric-lbl">Solutions</div>
                    </div>
                  </div>

                  <div className="badge-list">
                    {m.badges.map((b) => (
                      <span key={b} className="earned-badge">
                        {b}
                      </span>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          ) : section === 'kb' ? (
            /* Knowledge Base View */
            <>
              <div className="filter-bar">
                <div style={{ fontWeight: 600, color: 'var(--ink-secondary)', fontSize: 14 }}>
                  {posts.length} Verified {posts.length === 1 ? 'Guide' : 'Guides'}
                </div>
                <button className="btn btn-secondary btn-sm" onClick={() => setShowNewModal(true)}>
                  <Plus size={14} /> Write Guide
                </button>
              </div>
              {posts.length === 0 && !loading ? (
                <div className="empty-state">
                  <h3>No guides match your search</h3>
                  <p>Try a broader keyword or publish a new Knowledge Base guide.</p>
                </div>
              ) : (
                <div className="kb-grid">
                  {posts.map((post) => (
                    <article
                      key={post.id}
                      className="kb-card"
                      onClick={() => setActivePostId(post.id)}
                    >
                      <div>
                        <div className="topic-badges">
                          <span className="badge badge-article">
                            <BookOpen size={11} /> Guide
                          </span>
                          <span className="badge badge-discussion">
                            {Math.max(1, Math.ceil(post.body.split(/\s+/).length / 180))} min read
                          </span>
                        </div>
                        <h3 style={{ fontSize: 17, marginBottom: 8, lineHeight: 1.35 }}>
                          {post.title}
                        </h3>
                        <p className="topic-excerpt" style={{ marginBottom: 0 }}>
                          {post.body.replace(/[#*`]/g, '')}
                        </p>
                      </div>

                      <div className="topic-footer">
                        <div className="topic-meta">
                          <Avatar name={post.authorName} src={post.authorAvatar} size={22} />
                          <span>{post.authorName}</span>
                        </div>
                        <div className="topic-stats">
                          <span className="topic-stat-item">
                            <ChevronUp size={14} /> {post.upvoteCount}
                          </span>
                          <span className="topic-stat-item">
                            <Eye size={14} /> {post.viewCount}
                          </span>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          ) : (
            /* Feed, Q&A, and Product Ideas Views */
            <>
              <div className="filter-bar">
                {section === 'ideas' ? (
                  <div className="pill-group">
                    <button
                      className={`filter-pill ${ideaFilter === '' ? 'active' : ''}`}
                      onClick={() => setIdeaFilter('')}
                    >
                      All Ideas
                    </button>
                    {(
                      ['submitted', 'under_review', 'planned', 'in_progress', 'shipped'] as const
                    ).map((st) => (
                      <button
                        key={st}
                        className={`filter-pill ${ideaFilter === st ? 'active' : ''}`}
                        onClick={() => setIdeaFilter(st)}
                      >
                        {IDEA_STATUS_LABELS[st]}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="pill-group">
                    <button
                      className={`filter-pill ${quickFilter === 'all' ? 'active' : ''}`}
                      onClick={() => setQuickFilter('all')}
                    >
                      All
                    </button>
                    <button
                      className={`filter-pill ${quickFilter === 'unanswered' ? 'active' : ''}`}
                      onClick={() => setQuickFilter('unanswered')}
                    >
                      Unanswered
                    </button>
                    <button
                      className={`filter-pill ${quickFilter === 'solved' ? 'active' : ''}`}
                      onClick={() => setQuickFilter('solved')}
                    >
                      Solved
                    </button>
                    {currentUser && (
                      <button
                        className={`filter-pill ${quickFilter === 'saved' ? 'active' : ''}`}
                        onClick={() => setQuickFilter('saved')}
                      >
                        Saved ({bookmarkedIds.size})
                      </button>
                    )}
                  </div>
                )}

                <select
                  aria-label="Sort topics"
                  className="sort-select"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as 'latest' | 'top' | 'active')}
                >
                  <option value="latest">Newest</option>
                  <option value="top">Most Voted</option>
                  <option value="active">Recently Active</option>
                </select>
              </div>

              {loading && posts.length === 0 ? (
                <div className="empty-state">
                  <p>Loading community conversations...</p>
                </div>
              ) : posts.length === 0 ? (
                <div className="empty-state">
                  <h3>No matching topics yet</h3>
                  <p>Start the conversation by posting a question, idea, or playbook.</p>
                  <button
                    className="btn btn-primary btn-sm"
                    style={{ marginTop: 12 }}
                    onClick={() => setShowNewModal(true)}
                  >
                    <Plus size={14} /> Start a Topic
                  </button>
                </div>
              ) : (
                <div className="topic-list">
                  {posts.map((post) => {
                    const cat = categoryMap.get(post.categoryId);
                    const voted = votedKeys.has(`post:${post.id}`);
                    const saved = bookmarkedIds.has(post.id);
                    return (
                      <article key={post.id} className="topic-card">
                        <div className="vote-col">
                          <button
                            className={`vote-btn ${voted ? 'voted' : ''}`}
                            onClick={() => handleToggleVote('post', post.id)}
                            aria-label={`Upvote ${post.title}`}
                          >
                            <ChevronUp size={17} />
                            <span>{post.upvoteCount}</span>
                          </button>
                        </div>

                        <div className="topic-main">
                          <div className="topic-badges">
                            {post.isPinned && (
                              <span className="badge badge-pinned">
                                <Pin size={11} /> Pinned
                              </span>
                            )}
                            <span className={`badge badge-${post.type}`}>{post.type}</span>
                            {post.status === 'solved' && (
                              <span className="badge badge-solved">
                                <CheckCircle2 size={11} /> Solved
                              </span>
                            )}
                            {post.ideaStatus && (
                              <span className={`badge badge-roadmap ${post.ideaStatus}`}>
                                {IDEA_STATUS_LABELS[post.ideaStatus]}
                              </span>
                            )}
                            {cat && (
                              <span className="badge badge-discussion">{cat.name}</span>
                            )}
                          </div>

                          <button
                            className="topic-title-btn"
                            onClick={() => setActivePostId(post.id)}
                          >
                            {post.title}
                          </button>

                          <p className="topic-excerpt">{post.body.replace(/[#*`]/g, '')}</p>

                          <div className="topic-footer">
                            <div className="topic-meta">
                              <Avatar name={post.authorName} src={post.authorAvatar} size={22} />
                              <strong style={{ color: 'var(--ink-primary)' }}>
                                {post.authorName}
                              </strong>
                              <span>· {formatRelativeTime(post.createdAt)}</span>
                              {post.tags.slice(0, 3).map((tag) => (
                                <span key={tag} className="tag-chip">
                                  #{tag}
                                </span>
                              ))}
                            </div>

                            <div className="topic-stats">
                              <span className="topic-stat-item">
                                <MessageSquare size={14} /> {post.replyCount}
                              </span>
                              <span className="topic-stat-item">
                                <Eye size={14} /> {post.viewCount}
                              </span>
                              <button
                                className={`bookmark-btn ${saved ? 'saved' : ''}`}
                                onClick={() => handleToggleBookmark(post.id)}
                                aria-label={saved ? 'Remove bookmark' : 'Bookmark topic'}
                              >
                                <Bookmark size={15} fill={saved ? 'currentColor' : 'none'} />
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </main>

      {/* Modals */}
      {showNewModal && (
        <NewTopicModal
          categories={categories}
          defaultType={defaultNewType}
          defaultCategoryId={selectedCategory || undefined}
          onClose={() => setShowNewModal(false)}
          ensureSignedIn={ensureSignedIn}
          onCreated={(created) => {
            setShowNewModal(false);
            setPosts((prev) => [created, ...prev]);
            setVotedKeys((prev) => new Set(prev).add(`post:${created.id}`));
            setCategories((prev) =>
              prev.map((c) =>
                c.id === created.categoryId ? { ...c, postCount: c.postCount + 1 } : c
              )
            );
            setActivePostId(created.id);
            loadAccountState();
          }}
        />
      )}

      {activePostId && (
        <TopicDetailModal
          postId={activePostId}
          categories={categories}
          currentUser={currentUser}
          votedKeys={votedKeys}
          bookmarkedIds={bookmarkedIds}
          onClose={() => setActivePostId(null)}
          onToggleVote={handleToggleVote}
          onToggleBookmark={handleToggleBookmark}
          ensureSignedIn={ensureSignedIn}
          onPostUpdated={(updated) => {
            setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
          }}
          onPostDeleted={(deletedId) => {
            setActivePostId(null);
            setPosts((prev) => prev.filter((p) => p.id !== deletedId));
            loadCommunityData();
          }}
        />
      )}

      {adminTab && currentUser && (
        <AdminModal
          initialTab={adminTab}
          currentUser={currentUser}
          categories={categories}
          members={members}
          onClose={() => setAdminTab(null)}
          onUserUpdated={(user) => {
            setCurrentUser(user);
            setMembers((prev) => prev.map((m) => (m.uid === user.uid ? user : m)));
          }}
          onCategoryCreated={(cat) => setCategories((prev) => [...prev, cat])}
          onMemberRoleUpdated={(member) =>
            setMembers((prev) => prev.map((m) => (m.uid === member.uid ? member : m)))
          }
        />
      )}
    </div>
  );
};
