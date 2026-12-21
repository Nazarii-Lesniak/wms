DELETE FROM auth_rate_limits
WHERE scope = 'outbound_write';

ALTER TABLE auth_rate_limits
  DROP CONSTRAINT IF EXISTS chk_auth_rate_limits_scope;

ALTER TABLE auth_rate_limits
  ADD CONSTRAINT chk_auth_rate_limits_scope CHECK (
    scope IN (
      'sign_in_pair',
      'sign_in_ip',
      'sign_up_ip',
      'direct_add_user',
      'inbound_tasks_write'
    )
  );
