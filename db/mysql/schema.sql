-- NanCommunity MySQL 8.0 Schema (v2.0 — Cloud SQL for MySQL compatible)
-- Maps 1:1 to Firestore top-level collections defined in firebase-blueprint.json

CREATE TABLE IF NOT EXISTS users (
  uid VARCHAR(128) NOT NULL PRIMARY KEY,
  display_name VARCHAR(80) NOT NULL,
  email VARCHAR(255) NOT NULL DEFAULT '',
  photo_url VARCHAR(500) NOT NULL DEFAULT '',
  bio VARCHAR(300) NOT NULL DEFAULT '',
  company VARCHAR(100) NOT NULL DEFAULT '',
  role ENUM('member', 'moderator', 'admin') NOT NULL DEFAULT 'member',
  points INT NOT NULL DEFAULT 0,
  rank_title VARCHAR(40) NOT NULL DEFAULT 'Newcomer',
  badges JSON NOT NULL,
  post_count INT NOT NULL DEFAULT 0,
  reply_count INT NOT NULL DEFAULT 0,
  solution_count INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  INDEX idx_users_points (points DESC),
  INDEX idx_users_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS categories (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(240) NOT NULL,
  icon VARCHAR(40) NOT NULL DEFAULT 'message-square',
  accent_color VARCHAR(16) NOT NULL DEFAULT '#1D4ED8',
  default_post_type ENUM('question', 'discussion', 'idea', 'article') NOT NULL DEFAULT 'discussion',
  sort_order INT NOT NULL DEFAULT 0,
  post_count INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_categories_sort (sort_order ASC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS posts (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  type ENUM('question', 'discussion', 'idea', 'article') NOT NULL,
  category_id VARCHAR(64) NOT NULL,
  title VARCHAR(160) NOT NULL,
  body MEDIUMTEXT NOT NULL,
  tags JSON NOT NULL,
  author_id VARCHAR(128) NOT NULL,
  author_name VARCHAR(80) NOT NULL,
  author_avatar VARCHAR(500) NOT NULL DEFAULT '',
  author_rank VARCHAR(40) NOT NULL DEFAULT 'Newcomer',
  status ENUM('open', 'solved', 'closed') NOT NULL DEFAULT 'open',
  idea_status ENUM('', 'submitted', 'under_review', 'planned', 'in_progress', 'shipped', 'declined') NOT NULL DEFAULT '',
  accepted_reply_id VARCHAR(64) NULL,
  upvote_count INT NOT NULL DEFAULT 0,
  reply_count INT NOT NULL DEFAULT 0,
  view_count INT NOT NULL DEFAULT 0,
  is_pinned TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_posts_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
  INDEX idx_posts_category (category_id, created_at DESC),
  INDEX idx_posts_type (type, upvote_count DESC),
  INDEX idx_posts_author (author_id, created_at DESC),
  INDEX idx_posts_pinned_created (is_pinned DESC, created_at DESC),
  FULLTEXT INDEX ft_posts_search (title, body)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS replies (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  post_id VARCHAR(64) NOT NULL,
  author_id VARCHAR(128) NOT NULL,
  author_name VARCHAR(80) NOT NULL,
  author_avatar VARCHAR(500) NOT NULL DEFAULT '',
  author_rank VARCHAR(40) NOT NULL DEFAULT 'Newcomer',
  body TEXT NOT NULL,
  is_accepted TINYINT(1) NOT NULL DEFAULT 0,
  upvote_count INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_replies_post FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
  INDEX idx_replies_post (post_id, is_accepted DESC, created_at ASC),
  INDEX idx_replies_author (author_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS votes (
  id VARCHAR(200) NOT NULL PRIMARY KEY,
  target_type ENUM('post', 'reply') NOT NULL,
  target_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(128) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_votes_target_user (target_type, target_id, user_id),
  INDEX idx_votes_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS bookmarks (
  id VARCHAR(200) NOT NULL PRIMARY KEY,
  user_id VARCHAR(128) NOT NULL,
  post_id VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_bookmarks_user_post (user_id, post_id),
  CONSTRAINT fk_bookmarks_post FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
  INDEX idx_bookmarks_user (user_id, created_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  user_id VARCHAR(128) NOT NULL,
  type ENUM('reply', 'solution', 'idea_status', 'space_post', 'escalation') NOT NULL,
  title VARCHAR(160) NOT NULL,
  message VARCHAR(300) NOT NULL,
  post_id VARCHAR(64) NOT NULL DEFAULT '',
  actor_name VARCHAR(80) NOT NULL DEFAULT '',
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_notifications_user (user_id, is_read, created_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS subscriptions (
  id VARCHAR(200) NOT NULL PRIMARY KEY,
  user_id VARCHAR(128) NOT NULL,
  category_id VARCHAR(64) NOT NULL,
  digest_frequency ENUM('instant', 'weekly') NOT NULL DEFAULT 'instant',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_subscriptions_user_cat (user_id, category_id),
  INDEX idx_subscriptions_cat (category_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  community_name VARCHAR(80) NOT NULL DEFAULT 'NanCommunity',
  tagline VARCHAR(200) NOT NULL DEFAULT '',
  brand_color VARCHAR(16) NOT NULL DEFAULT '#1D4ED8',
  announcement_banner VARCHAR(240) NOT NULL DEFAULT '',
  webhook_url VARCHAR(500) NOT NULL DEFAULT '',
  webhook_events JSON NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
