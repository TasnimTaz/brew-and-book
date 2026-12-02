// Small client-safe validators shared by the customer-facing forms.
// Mirrors the server rules without importing server-only modules.

/** True for a Bangladesh mobile number in any common format (01…, +8801…, 8801…). */
export function isBdPhone(input: string): boolean {
  if (!input) return false;
  const digits = input.replace(/\D/g, '');
  let normalized = digits;
  if (normalized.startsWith('00880')) normalized = normalized.slice(2);
  if (normalized.startsWith('8801')) normalized = `0${normalized.slice(3)}`;
  if (/^1\d{9}$/.test(normalized)) normalized = `0${normalized}`;
  return /^01[3-9]\d{8}$/.test(normalized);
}

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

/** Returns a human-readable problem with the password, or null when it is fine. */
export function passwordIssue(password: string): string | null {
  if (!password) return 'Password is required.';
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  if (/^\d{4,9}$/.test(password)) return 'Mix letters and numbers — not only digits.';
  return null;
}

export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}
