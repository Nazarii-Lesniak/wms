DROP INDEX IF EXISTS idx_verifications_identifier;
DROP TABLE IF EXISTS verifications;

DROP INDEX IF EXISTS uq_accounts_provider_account;
DROP INDEX IF EXISTS idx_accounts_user_id;
DROP TABLE IF EXISTS accounts;

DROP INDEX IF EXISTS idx_sessions_user_id;
DROP TABLE IF EXISTS sessions;

DROP INDEX IF EXISTS uq_users_username_lower;
DROP INDEX IF EXISTS uq_users_email_lower;
DROP TABLE IF EXISTS users;
