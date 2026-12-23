CREATE TABLE admin_login_rate_limits (
  key_hash char(64) PRIMARY KEY,
  failure_count integer NOT NULL CHECK (failure_count > 0),
  window_started_at timestamptz NOT NULL,
  window_expires_at timestamptz NOT NULL,
  CONSTRAINT admin_login_rate_limits_window_order_check
    CHECK (window_expires_at > window_started_at)
);

CREATE INDEX admin_login_rate_limits_expiry_idx
  ON admin_login_rate_limits (window_expires_at);
