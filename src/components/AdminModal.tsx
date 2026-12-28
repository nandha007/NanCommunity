import React, { useState } from 'react';
import { Download, Plus, Shield, User as UserIcon, X } from 'lucide-react';
import { Category, PostType, UserProfile, UserRole } from '../types';
import { api } from '../lib/api';
import { Avatar } from './Avatar';

interface AdminModalProps {
  initialTab: 'profile' | 'spaces' | 'members' | 'export';
  currentUser: UserProfile;
  categories: Category[];
  members: UserProfile[];
  onClose: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onCategoryCreated: (category: Category) => void;
  onMemberRoleUpdated: (member: UserProfile) => void;
}

export const AdminModal: React.FC<AdminModalProps> = ({
  initialTab,
  currentUser,
  categories,
  members,
  onClose,
  onUserUpdated,
  onCategoryCreated,
  onMemberRoleUpdated,
}) => {
  const isAdmin = currentUser.role === 'admin';
  const [tab, setTab] = useState(initialTab);
  const [displayName, setDisplayName] = useState(currentUser.displayName);
  const [company, setCompany] = useState(currentUser.company || '');
  const [bio, setBio] = useState(currentUser.bio || '');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // New Space state
  const [spaceName, setSpaceName] = useState('');
  const [spaceDesc, setSpaceDesc] = useState('');
  const [spaceType, setSpaceType] = useState<PostType>('discussion');
  const [spaceColor, setSpaceColor] = useState('#1D4ED8');

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const { user } = await api.updateProfile({ displayName, company, bio });
      onUserUpdated(user);
      setStatusMsg('Profile updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSpace = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const { category } = await api.createCategory({
        name: spaceName,
        description: spaceDesc,
        accentColor: spaceColor,
        defaultPostType: spaceType,
      });
      onCategoryCreated(category);
      setSpaceName('');
      setSpaceDesc('');
      setStatusMsg(`Space "${category.name}" created.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create space.');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (uid: string, role: UserRole) => {
    setError(null);
    setStatusMsg(null);
    try {
      const { member } = await api.updateMemberRole(uid, role);
      onMemberRoleUpdated(member);
      setStatusMsg(`Updated ${member.displayName}'s role to ${role}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role.');
    }
  };

  const handleExport = async (format: 'json' | 'sql') => {
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      await api.downloadExport(format);
      setStatusMsg(`Downloaded ${format.toUpperCase()} community archive.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Account and community administration">
      <div className="modal-panel narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{isAdmin && tab !== 'profile' ? 'Community Administration' : 'Your Profile'}</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="tab-strip">
            <button
              className={`tab-btn ${tab === 'profile' ? 'active' : ''}`}
              onClick={() => {
                setTab('profile');
                setStatusMsg(null);
                setError(null);
              }}
            >
              <UserIcon size={14} style={{ verticalAlign: -2, marginRight: 5 }} />
              My Profile
            </button>
            {isAdmin && (
              <>
                <button
                  className={`tab-btn ${tab === 'spaces' ? 'active' : ''}`}
                  onClick={() => {
                    setTab('spaces');
                    setStatusMsg(null);
                    setError(null);
                  }}
                >
                  Spaces ({categories.length})
                </button>
                <button
                  className={`tab-btn ${tab === 'members' ? 'active' : ''}`}
                  onClick={() => {
                    setTab('members');
                    setStatusMsg(null);
                    setError(null);
                  }}
                >
                  <Shield size={14} style={{ verticalAlign: -2, marginRight: 5 }} />
                  Roles
                </button>
                <button
                  className={`tab-btn ${tab === 'export' ? 'active' : ''}`}
                  onClick={() => {
                    setTab('export');
                    setStatusMsg(null);
                    setError(null);
                  }}
                >
                  <Download size={14} style={{ verticalAlign: -2, marginRight: 5 }} />
                  Data Export
                </button>
              </>
            )}
          </div>

          {error && (
            <div className="notice-box error" style={{ marginBottom: 14 }} role="alert">
              {error}
            </div>
          )}
          {statusMsg && (
            <div
              className="notice-box"
              style={{
                marginBottom: 14,
                background: 'var(--emerald-soft)',
                borderColor: 'var(--emerald-border)',
                color: 'var(--emerald)',
              }}
            >
              {statusMsg}
            </div>
          )}

          {tab === 'profile' && (
            <form onSubmit={handleSaveProfile}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 18 }}>
                <Avatar name={currentUser.displayName} src={currentUser.photoURL} size={48} />
                <div>
                  <div style={{ fontWeight: 700 }}>{currentUser.displayName}</div>
                  <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                    {currentUser.rank} · {currentUser.points} pts · Role: {currentUser.role}
                  </div>
                </div>
              </div>

              <div className="field">
                <label htmlFor="prof-name">Display Name</label>
                <input
                  id="prof-name"
                  className="input"
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="prof-company">Company / Team</label>
                <input
                  id="prof-company"
                  className="input"
                  maxLength={100}
                  placeholder="e.g., Acme Corp"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="prof-bio">Bio</label>
                <textarea
                  id="prof-bio"
                  className="textarea"
                  style={{ minHeight: 88 }}
                  maxLength={300}
                  placeholder="Share what you build or how you help customers..."
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                />
              </div>

              {currentUser.badges.length > 0 && (
                <div className="field">
                  <label>Earned Badges</label>
                  <div className="badge-list">
                    {currentUser.badges.map((b) => (
                      <span key={b} className="earned-badge">
                        {b}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </form>
          )}

          {tab === 'spaces' && isAdmin && (
            <>
              <form onSubmit={handleCreateSpace} style={{ marginBottom: 20 }}>
                <div className="field">
                  <label htmlFor="sp-name">New Space Name</label>
                  <input
                    id="sp-name"
                    className="input"
                    maxLength={80}
                    placeholder="e.g., Integrations & API"
                    value={spaceName}
                    onChange={(e) => setSpaceName(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="sp-desc">Description</label>
                  <input
                    id="sp-desc"
                    className="input"
                    maxLength={240}
                    placeholder="What should members post in this space?"
                    value={spaceDesc}
                    onChange={(e) => setSpaceDesc(e.target.value)}
                    required
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 12 }}>
                  <div className="field">
                    <label htmlFor="sp-type">Default Topic Type</label>
                    <select
                      id="sp-type"
                      className="select"
                      value={spaceType}
                      onChange={(e) => setSpaceType(e.target.value as PostType)}
                    >
                      <option value="discussion">Discussion</option>
                      <option value="question">Question (Q&A)</option>
                      <option value="idea">Product Idea</option>
                      <option value="article">Knowledge Base Guide</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="sp-color">Accent</label>
                    <input
                      id="sp-color"
                      type="color"
                      className="input"
                      style={{ height: 40, padding: 4 }}
                      value={spaceColor}
                      onChange={(e) => setSpaceColor(e.target.value)}
                    />
                  </div>
                </div>
                <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                  <Plus size={14} /> Add Space
                </button>
              </form>

              <div>
                {categories.map((c) => (
                  <div key={c.id} className="admin-row">
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{c.name}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>{c.description}</div>
                    </div>
                    <span className="space-count">{c.postCount} topics</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === 'members' && isAdmin && (
            <div>
              {members.map((m) => (
                <div key={m.uid} className="admin-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Avatar name={m.displayName} src={m.photoURL} size={30} />
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{m.displayName}</div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                        {m.rank} · {m.points} pts
                      </div>
                    </div>
                  </div>
                  <select
                    aria-label={`Role for ${m.displayName}`}
                    className="sort-select"
                    value={m.role}
                    disabled={m.uid === currentUser.uid}
                    onChange={(e) => handleRoleChange(m.uid, e.target.value as UserRole)}
                  >
                    <option value="member">Member</option>
                    <option value="moderator">Moderator</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              ))}
            </div>
          )}

          {tab === 'export' && isAdmin && (
            <div>
              <div className="export-card">
                <h3 style={{ fontSize: 15, marginBottom: 6 }}>SQL Relational Export (.sql)</h3>
                <p style={{ fontSize: 13.5, color: 'var(--ink-secondary)', margin: '0 0 12px' }}>
                  Downloads the full table schema and all community records (members, spaces,
                  topics, replies, votes, and bookmarks) ready to import into MySQL.
                </p>
                <button
                  className="btn btn-primary btn-sm"
                  disabled={saving}
                  onClick={() => handleExport('sql')}
                >
                  <Download size={14} /> Download SQL Dump
                </button>
              </div>

              <div className="export-card" style={{ marginBottom: 0 }}>
                <h3 style={{ fontSize: 15, marginBottom: 6 }}>JSON Full Archive (.json)</h3>
                <p style={{ fontSize: 13.5, color: 'var(--ink-secondary)', margin: '0 0 12px' }}>
                  Downloads a structured JSON backup of every collection for reporting, analytics,
                  or custom migration pipelines.
                </p>
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={saving}
                  onClick={() => handleExport('json')}
                >
                  <Download size={14} /> Download JSON Snapshot
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
