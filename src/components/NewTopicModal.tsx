import React, { useState } from 'react';
import { BookOpen, HelpCircle, Lightbulb, MessageSquare, X } from 'lucide-react';
import { Category, Post, PostType } from '../types';
import { api } from '../lib/api';
import { MarkdownToolbar } from './MarkdownToolbar';

interface NewTopicModalProps {
  categories: Category[];
  defaultType?: PostType;
  defaultCategoryId?: string;
  onClose: () => void;
  onCreated: (post: Post) => void;
  ensureSignedIn: () => Promise<boolean>;
}

const POST_TYPES: { id: PostType; label: string; icon: React.ReactNode }[] = [
  { id: 'question', label: 'Question', icon: <HelpCircle size={17} /> },
  { id: 'idea', label: 'Product Idea', icon: <Lightbulb size={17} /> },
  { id: 'discussion', label: 'Discussion', icon: <MessageSquare size={17} /> },
  { id: 'article', label: 'KB Guide', icon: <BookOpen size={17} /> },
];

export const NewTopicModal: React.FC<NewTopicModalProps> = ({
  categories,
  defaultType = 'question',
  defaultCategoryId,
  onClose,
  onCreated,
  ensureSignedIn,
}) => {
  const [type, setType] = useState<PostType>(defaultType);
  const [categoryId, setCategoryId] = useState<string>(
    defaultCategoryId ||
      categories.find((c) => c.defaultPostType === defaultType)?.id ||
      categories[0]?.id ||
      'qa-support'
  );
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleTypeSelect = (nextType: PostType) => {
    setType(nextType);
    const matchingCat = categories.find((c) => c.defaultPostType === nextType);
    if (matchingCat) setCategoryId(matchingCat.id);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (title.trim().length < 5) {
      setError('Please enter a clear title (at least 5 characters).');
      return;
    }
    if (body.trim().length < 10) {
      setError('Please include enough detail (at least 10 characters).');
      return;
    }

    setSubmitting(true);
    try {
      const signedIn = await ensureSignedIn();
      if (!signedIn) {
        setSubmitting(false);
        return;
      }
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 5);
      const { post } = await api.createPost({ type, categoryId, title, body, tags });
      onCreated(post);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish topic.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Create new topic">
      <div className="modal-panel narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Start a New Topic</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {error && (
              <div className="notice-box error" style={{ marginBottom: 16 }} role="alert">
                {error}
              </div>
            )}

            <div className="field">
              <label>Topic Type</label>
              <div className="type-selector">
                {POST_TYPES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`type-option ${type === t.id ? 'active' : ''}`}
                    onClick={() => handleTypeSelect(t.id)}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label htmlFor="topic-space">Space</label>
              <select
                id="topic-space"
                className="select"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="topic-title">Title</label>
              <input
                id="topic-title"
                className="input"
                maxLength={160}
                placeholder={
                  type === 'question'
                    ? 'What do you need help solving?'
                    : type === 'idea'
                    ? 'Summarize your feature request...'
                    : type === 'article'
                    ? 'Guide title (e.g., How to configure SSO)...'
                    : 'What would you like to discuss?'
                }
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="topic-body">Details</label>
              <MarkdownToolbar
                id="topic-body"
                maxLength={12000}
                placeholder="Share context, steps, or examples so community members can jump right in..."
                value={body}
                onChange={setBody}
                required
              />
            </div>

            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="topic-tags">Tags (comma-separated, up to 5)</label>
              <input
                id="topic-tags"
                className="input"
                placeholder="onboarding, api, best-practices"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
              />
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Publishing...' : 'Publish Topic'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
