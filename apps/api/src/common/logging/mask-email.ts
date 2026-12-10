/**
 * Masks an email for logs: `youssef.ali@mawid.example` → `y***@mawid.example`.
 *
 * Threat: logs are read by more people (and tools) than the database, so they must not hold PII
 * (Standards §10). The first letter and domain are kept so support can still tell attempts apart.
 */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) {
    return '***';
  }
  return `${email[0] ?? ''}***${email.slice(at)}`;
}
