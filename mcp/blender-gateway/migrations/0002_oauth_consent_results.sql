-- Stores a short-lived, encrypted OAuth redirect so duplicate consent POSTs
-- can safely replay the same authorization response without exposing its code.
CREATE TABLE IF NOT EXISTS oauth_consent_results (
  session_id TEXT PRIMARY KEY,
  redirect_ciphertext TEXT NOT NULL,
  csrf_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_oauth_consent_results_expires_at
  ON oauth_consent_results (expires_at);
