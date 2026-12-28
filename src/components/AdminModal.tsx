import React, { useEffect, useState } from 'react';
import { Download, Palette, Plus, Shield, User as UserIcon, Webhook, X } from 'lucide-react';
import { Category, CommunitySettings, PostType, UserProfile, UserRole } from '../types';
import { api } from '../lib/api';
import { Avatar } from './Avatar';

const BRAND_PRESETS = [
  { name: 'Cobalt', hex: '#1D4ED8' },
  { name: 'Forest', hex: '#047857' },
  { name: 'Teal', hex: '#0F766E' },
  { name: 'Slate', hex: '#334155' },
  { name: 'Indigo', hex: '#4338CA' },
];

const WEBHOOK_EVENT_OPTIONS = [
  {
    id: 'new_question',
    label: 'New Questions',
    desc: 'Notify when a member posts a new question',
  },
  {
    id: 'new_idea',
    label: 'New Product Ideas',
    desc: 'Notify when a customer submits a new feature idea',
  },
  {
    id: 'escalation',
    label: 'Support Escalations',
    desc: 'Dispatch payload when a moderator escalates a topic',
  },
];

interface AdminModalProps {
  initialTab: 'profile' | 'spaces' | 'members' | 'branding' | 'export';
  currentUser: UserProfile;
  categories: Category[];
  members: UserProfile[];
  settings?: CommunitySettings | null;
  onClose: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onCategoryCreated: (category: Category) => void;
  onMemberRoleUpdated: (member: UserProfile) => void;
  onSettingsUpdated?: (settings: CommunitySettings) => void;
}

export const AdminModal: React.FC<AdminModalProps> = ({
  initialTab,
  currentUser,
  categories,
  members,
  settings,
  onClose,
  onUserUpdated,
  onCategoryCreated,
  onMemberRoleUpdated,
  onSettingsUpdated,
}) => {
  const isAdmin = currentUser.role === 'admin';
  const [tab, setTab] = useState<'profile' | 'spaces' | 'members' | 'branding' | 'export'>(
    initialTab
  );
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

  // Branding & Webhooks state
  const [communityName, setCommunityName] = useState(settings?.communityName || 'NanCommunity');
  const [tagline, setTagline] = useState(settings?.tagline || '');
  const [brandColor, setBrandColor] = useState(settings?.brandColor || '#1D4ED8');
  const [announcementBanner, setAnnouncementBanner] = useState(settings?.announcementBanner || '');
  const [webhookUrl, setWebhookUrl] = useState(settings?.webhookUrl || '');
  const [webhookEvents, setWebhookEvents] = useState<string[]>(
    settings?.webhookEvents?.length
      ? settings.webhookEvents
      : ['new_question', 'new_idea', 'escalation']
  );
  const [loadingSettings, setLoadingSettings] = useState(false);
  const [adminSettingsLoaded, setAdminSettingsLoaded] = useState(false);

  useEffect(() => {
    if (!isAdmin || tab !== 'branding' || adminSettingsLoaded) return;
    let active = true;
    setLoadingSettings(true);
    api
      .getAdminSettings()
      .then(({ settings: loaded }) => {
        if (!active) return;
        setCommunityName(loaded.communityName || 'NanCommunity');
        setTagline(loaded.tagline || '');
        setBrandColor(loaded.brandColor || '#1D4ED8');
        setAnnouncementBanner(loaded.announcementBanner || '');
        setWebhookUrl(loaded.webhookUrl || '');
        setWebhookEvents(Array.isArray(loaded.webhookEvents) ? loaded.webhookEvents : []);
        setAdminSettingsLoaded(true);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load branding settings.');
      })
      .finally(() => {
        if (active) setLoadingSettings(false);
      });
    return () => {
      active = false;
    };
  }, [isAdmin, tab, adminSettingsLoaded]);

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

  const handleToggleWebhookEvent = (eventId: string) => {
    setWebhookEvents((prev) =>
      prev.includes(eventId) ? prev.filter((id) => id !== eventId) : [...prev, eventId]
    );
  };

  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedHex = brandColor.trim();
    if (!/^#[0-9a-fA-F]{6}$/.test(trimmedHex)) {
      setError('Primary brand color must be a valid 6-digit hex code (e.g., #1D4ED8).');
      return;
    }
    const trimmedUrl = webhookUrl.trim();
    if (trimmedUrl && !/^https?:\/\//i.test(trimmedUrl)) {
      setError('Webhook URL must start with https:// or http://.');
      return;
    }

    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const { settings: updated } = await api.updateAdminSettings({
        communityName: communityName.trim() || 'NanCommunity',
        tagline: tagline.trim(),
        brandColor: trimmedHex,
        announcementBanner: announcementBanner.trim(),
        webhookUrl: trimmedUrl,
        webhookEvents,
      });
      setCommunityName(updated.communityName);
      setTagline(updated.tagline);
      setBrandColor(updated.brandColor);
      setAnnouncementBanner(updated.announcementBanner);
      if (updated.webhookUrl !== undefined) {
        setWebhookUrl(updated.webhookUrl);
      }
      setWebhookEvents(updated.webhookEvents);
      onSettingsUpdated?.(updated);
      setStatusMsg('Branding and webhook settings saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save branding settings.');
    } finally {
      setSaving(false);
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
                  className={`tab-btn ${tab === 'branding' ? 'active' : ''}`}
                  onClick={() => {
                    setTab('branding');
                    setStatusMsg(null);
                    setError(null);
                  }}
                >
                  <Palette size={14} style={{ verticalAlign: -2, marginRight: 5 }} />
                  Branding & Webhooks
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

          {tab === 'branding' && isAdmin && (
            <form onSubmit={handleSaveBranding}>
              {loadingSettings ? (
                <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--ink-muted)' }}>
                  Loading branding and webhook configuration...
                </div>
              ) : (
                <>
                  <div className="field">
                    <label htmlFor="brand-name">Community Name</label>
                    <input
                      id="brand-name"
                      className="input"
                      maxLength={80}
                      placeholder="NanCommunity"
                      value={communityName}
                      onChange={(e) => setCommunityName(e.target.value)}
                      required
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="brand-tagline">Hero Tagline</label>
                    <input
                      id="brand-tagline"
                      className="input"
                      maxLength={200}
                      placeholder="Find verified answers, vote on product ideas, and share customer workflows."
                      value={tagline}
                      onChange={(e) => setTagline(e.target.value)}
                    />
                  </div>

                  <div className="field">
                    <label htmlFor="brand-color-hex">Primary Brand Color</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <input
                        id="brand-color-picker"
                        aria-label="Brand color picker"
                        type="color"
                        className="input"
                        style={{ width: 52, height: 40, padding: 4, flexShrink: 0 }}
                        value={/^#[0-9a-fA-F]{6}$/.test(brandColor) ? brandColor : '#1D4ED8'}
                        onChange={(e) => setBrandColor(e.target.value.toUpperCase())}
                      />
                      <input
                        id="brand-color-hex"
                        className="input"
                        style={{ fontFamily: 'var(--font-mono)', maxWidth: 140 }}
                        maxLength={7}
                        placeholder="#1D4ED8"
                        value={brandColor}
                        onChange={(e) => setBrandColor(e.target.value)}
                      />
                      <div className="color-presets" role="group" aria-label="Brand color presets">
                        {BRAND_PRESETS.map((preset) => {
                          const isActive = brandColor.toUpperCase() === preset.hex.toUpperCase();
                          return (
                            <button
                              key={preset.hex}
                              type="button"
                              title={`${preset.name} (${preset.hex})`}
                              aria-label={`${preset.name} ${preset.hex}`}
                              className={`color-swatch ${isActive ? 'active' : ''}`}
                              style={{ backgroundColor: preset.hex }}
                              onClick={() => setBrandColor(preset.hex)}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="field">
                    <label htmlFor="brand-announcement">Top Announcement Banner (Optional)</label>
                    <input
                      id="brand-announcement"
                      className="input"
                      maxLength={240}
                      placeholder="e.g., Scheduled maintenance Sunday 2–3 AM UTC or Q1 release notes live!"
                      value={announcementBanner}
                      onChange={(e) => setAnnouncementBanner(e.target.value)}
                    />
                    <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 4 }}>
                      Leave blank to hide the global announcement bar.
                    </div>
                  </div>

                  <div
                    style={{
                      marginTop: 20,
                      paddingTop: 18,
                      borderTop: '1px solid var(--border-hairline)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 7,
                        fontWeight: 700,
                        fontSize: 14,
                        marginBottom: 12,
                      }}
                    >
                      <Webhook size={15} style={{ color: 'var(--brand)' }} />
                      <span>Outgoing Webhook Integration</span>
                    </div>

                    <div className="field">
                      <label htmlFor="brand-webhook-url">Webhook Endpoint URL</label>
                      <input
                        id="brand-webhook-url"
                        type="url"
                        className="input"
                        maxLength={300}
                        placeholder="https://hooks.slack.com/services/... (Slack, Discord, or Zapier)"
                        value={webhookUrl}
                        onChange={(e) => setWebhookUrl(e.target.value)}
                      />
                    </div>

                    <div className="field">
                      <label>Trigger Events</label>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {WEBHOOK_EVENT_OPTIONS.map((ev) => {
                          const checked = webhookEvents.includes(ev.id);
                          return (
                            <label
                              key={ev.id}
                              style={{
                                display: 'flex',
                                alignItems: 'flex-start',
                                gap: 10,
                                padding: '9px 12px',
                                borderRadius: 'var(--radius-sm)',
                                border: '1px solid var(--border-hairline)',
                                background: checked ? 'var(--brand-soft)' : 'var(--bg-canvas)',
                                cursor: 'pointer',
                                marginBottom: 0,
                                fontWeight: 500,
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleToggleWebhookEvent(ev.id)}
                                style={{ marginTop: 3 }}
                              />
                              <span>
                                <span
                                  style={{
                                    display: 'block',
                                    fontWeight: 600,
                                    fontSize: 13.5,
                                    color: 'var(--ink-primary)',
                                  }}
                                >
                                  {ev.label}
                                </span>
                                <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                                  {ev.desc}
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
                    <button type="submit" className="btn btn-primary" disabled={saving}>
                      {saving ? 'Saving...' : 'Save Branding & Webhooks'}
                    </button>
                  </div>
                </>
              )}
            </form>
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
