export function normalizePhone(input: unknown): string | null {
  if (typeof input !== 'string') {
    return null;
  }
  const cleaned = input.replace(/[\s\-()]/g, '');
  if (/^0\d{10}$/.test(cleaned)) {
    return `+234${cleaned.slice(1)}`;
  }
  if (/^\+2340\d{10}$/.test(cleaned)) {
    return `+234${cleaned.slice(5)}`;
  }
  if (/^2340\d{10}$/.test(cleaned)) {
    return `+234${cleaned.slice(4)}`;
  }
  if (/^234\d{10}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  // Strict E.164: country code must start with 1-9 (reject +0... invalid codes)
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}
