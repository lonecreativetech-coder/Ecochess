const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,15}$/;

const BLOCKED_WORDS = [
  'admin',
  'moderator',
  'facilitator',
  'ecochess',
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'dick',
  'pussy',
  'nigger',
  'nigga',
  'slut',
  'whore',
];

export function validateUsernameFormat(raw: unknown): {
  valid: boolean;
  normalized?: string;
  reason?: string;
} {
  if (typeof raw !== 'string') {
    return { valid: false, reason: 'Username must be a string.' };
  }
  const trimmed = raw.trim().replace(/^@/, '');
  if (!USERNAME_REGEX.test(trimmed)) {
    return {
      valid: false,
      reason: 'Use 3–15 characters: letters, numbers, and underscores only.',
    };
  }
  const lower = trimmed.toLowerCase();
  if (BLOCKED_WORDS.some((w) => lower.includes(w))) {
    return { valid: false, reason: 'That username is not allowed.' };
  }
  return { valid: true, normalized: trimmed };
}
