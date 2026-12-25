DELETE FROM auth_rate_limits
WHERE scope IN (
  'sandbox_reset_short',
  'sandbox_reset_daily',
  'analytics_manual_refresh'
);

ALTER TABLE auth_rate_limits
  DROP CONSTRAINT IF EXISTS chk_auth_rate_limits_scope;

ALTER TABLE auth_rate_limits
  ADD CONSTRAINT chk_auth_rate_limits_scope CHECK (
    scope IN (
      'sign_in_pair',
      'sign_in_ip',
      'sign_up_ip',
      'direct_add_user',
      'inbound_tasks_write',
      'outbound_write'
    )
  );
