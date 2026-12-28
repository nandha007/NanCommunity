import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  FolderOpen,
  Lightbulb,
  MessageSquare,
} from 'lucide-react';
import { formatRelativeTime, NotificationItem, NotificationType } from '../types';

export interface NotificationBellProps {
  notifications: NotificationItem[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onSelectPost: (postId: string) => void;
}

function renderTypeIcon(type: NotificationType): React.ReactNode {
  switch (type) {
    case 'solution':
      return <CheckCircle2 size={15} style={{ color: 'var(--emerald)' }} />;
    case 'idea_status':
      return <Lightbulb size={15} style={{ color: 'var(--amber)' }} />;
    case 'space_post':
      return <FolderOpen size={15} style={{ color: 'var(--sky)' }} />;
    case 'escalation':
      return <AlertTriangle size={15} style={{ color: 'var(--danger)' }} />;
    case 'reply':
    default:
      return <MessageSquare size={15} style={{ color: 'var(--brand)' }} />;
  }
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onSelectPost,
}) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleItemClick = (item: NotificationItem) => {
    if (!item.isRead) {
      onMarkRead(item.id);
    }
    if (item.postId) {
      onSelectPost(item.postId);
    }
    setOpen(false);
  };

  return (
    <div className="notif-wrap" ref={wrapRef} style={{ position: 'relative' }}>
      <button
        type="button"
        className="btn btn-ghost btn-sm notif-trigger"
        style={{ position: 'relative', padding: '7px 8px' }}
        onClick={() => setOpen((prev) => !prev)}
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="true"
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className="notif-badge" aria-hidden="true">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="notif-dropdown" role="region" aria-label="Notifications">
          <div className="notif-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <strong style={{ fontSize: 13.5, color: 'var(--ink-primary)' }}>Notifications</strong>
              {unreadCount > 0 && (
                <span className="badge badge-pinned">{unreadCount} new</span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ fontSize: 12, padding: '3px 7px' }}
                onClick={onMarkAllRead}
              >
                <CheckCheck size={13} /> Mark all read
              </button>
            )}
          </div>

          <div className="notif-list">
            {notifications.length === 0 ? (
              <div className="notif-empty">
                <p style={{ margin: 0, fontSize: 13, color: 'var(--ink-muted)' }}>
                  You&apos;re all caught up. Replies, accepted solutions, and roadmap updates will
                  appear here.
                </p>
              </div>
            ) : (
              notifications.slice(0, 20).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`notif-item ${!item.isRead ? 'unread' : ''}`}
                  onClick={() => handleItemClick(item)}
                >
                  <span className="notif-icon" aria-hidden="true">
                    {renderTypeIcon(item.type)}
                  </span>
                  <span className="notif-body">
                    <span className="notif-title">{item.title}</span>
                    {item.message && <span className="notif-message">{item.message}</span>}
                    <span className="notif-time">{formatRelativeTime(item.createdAt)}</span>
                  </span>
                  {!item.isRead && <span className="notif-dot" aria-label="Unread" />}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
