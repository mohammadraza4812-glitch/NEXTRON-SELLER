import crypto from 'node:crypto';
import type { AutoVerifyCheck } from '../db/schema.ts';

const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !password) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(password, salt, keyBuf.length);
    if (keyBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function generateOrderCode(): string {
  const year = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `NXT-${year}-${suffix}`;
}

export function generateResetCode(): string {
  const raw = crypto.randomBytes(5).toString('hex').toUpperCase();
  return `${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
}

export function normalizePaymentReference(method: string, raw: string): string {
  const trimmed = raw.trim().toUpperCase().replace(/\s+/g, '');
  if (method === 'google_play_redeem') {
    const alnum = trimmed.replace(/[^A-Z0-9]/g, '');
    if (alnum.length === 16) {
      return `${alnum.slice(0, 4)}-${alnum.slice(4, 8)}-${alnum.slice(8, 12)}-${alnum.slice(12, 16)}`;
    }
    return alnum;
  }
  return trimmed.replace(/[^A-Z0-9\-_]/g, '');
}

export function maskPaymentReference(method: string, normalized: string): string {
  const clean = normalized.replace(/[^A-Z0-9]/g, '');
  if (clean.length <= 4) return '****';
  const tail = clean.slice(-4);
  if (method === 'google_play_redeem') {
    return `****-****-****-${tail}`;
  }
  return `${'*'.repeat(Math.min(8, Math.max(4, clean.length - 4)))}${tail}`;
}

export function hashPaymentReference(normalized: string): string {
  const canonical = normalized.replace(/[^A-Z0-9]/g, '').toUpperCase();
  return crypto.createHash('sha256').update(`nextron-payref-v1:${canonical}`).digest('hex');
}

function hasLowEntropy(clean: string): boolean {
  if (clean.length < 6) return true;
  const uniqueChars = new Set(clean.split('')).size;
  if (uniqueChars <= 2) return true;
  if (/^(.)\1+$/.test(clean)) return true;
  const ascending = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (ascending.includes(clean)) return true;
  if (ascending.split('').reverse().join('').includes(clean)) return true;
  const blockedSamples = ['TEST', 'FAKE', 'DEMO', 'SAMPLE', 'ABCDEFGH', 'QWERTY', 'DUMMY'];
  if (blockedSamples.some((w) => clean.includes(w))) return true;
  return false;
}

export interface AutoVerifyInput {
  method: 'upi' | 'google_play_redeem' | 'bank_transfer';
  normalizedRef: string;
  submittedAmountInr: number;
  expectedAmountInr: number;
  consentAcknowledged: boolean;
  isDuplicate: boolean;
  existingApprovedOnOrder: boolean;
}

export interface AutoVerifyResult {
  status:
    | 'auto_verified_format'
    | 'flagged_duplicate'
    | 'format_invalid'
    | 'amount_mismatch'
    | 'needs_manual_review';
  score: number;
  checks: AutoVerifyCheck[];
}

/**
 * Automated pre-verification engine for payment references and redeem codes.
 * Validates syntax/structure, entropy, duplicate hashes, amount parity, and buyer consent.
 * Note: Never claims external redemption/bank settlement without authorized provider confirmation.
 */
export function runAutomatedPaymentVerification(input: AutoVerifyInput): AutoVerifyResult {
  const checks: AutoVerifyCheck[] = [];
  const clean = input.normalizedRef.replace(/[^A-Z0-9]/g, '');

  // 1. Format & length validation
  let formatValid = false;
  let formatDetail = '';
  if (input.method === 'google_play_redeem') {
    formatValid = /^[A-Z0-9]{16}$/.test(clean);
    formatDetail = formatValid
      ? 'Matches standard 16-character grouped redeem code syntax (XXXX-XXXX-XXXX-XXXX).'
      : 'Expected a valid 16-character alphanumeric code (e.g. XXXX-XXXX-XXXX-XXXX).';
  } else if (input.method === 'upi') {
    formatValid = /^\d{12}$/.test(clean) || /^[A-Z0-9]{10,22}$/.test(clean);
    formatDetail = formatValid
      ? /^\d{12}$/.test(clean)
        ? 'Matches standard 12-digit UPI UTR reference format.'
        : 'Matches accepted alphanumeric UPI reference length (10–22 chars).'
      : 'UPI UTR/reference must be 12 digits or 10–22 alphanumeric characters.';
  } else {
    formatValid = /^[A-Z0-9]{10,24}$/.test(clean);
    formatDetail = formatValid
      ? 'Matches accepted IMPS/NEFT/RTGS reference format.'
      : 'Bank transfer reference must be 10–24 alphanumeric characters.';
  }
  checks.push({ check: 'Reference Format', passed: formatValid, detail: formatDetail });

  // 2. Entropy / placeholder screen
  const entropyOk = !hasLowEntropy(clean);
  checks.push({
    check: 'Placeholder & Pattern Screen',
    passed: entropyOk,
    detail: entropyOk
      ? 'Passed anti-placeholder and character diversity screening.'
      : 'Flagged as sequential, repeated, or test-like reference pattern.',
  });

  // 3. Cross-order duplicate detection via SHA-256 hash
  const uniqueOk = !input.isDuplicate;
  checks.push({
    check: 'Duplicate Hash Check',
    passed: uniqueOk,
    detail: uniqueOk
      ? 'No matching reference hash found in previous submissions.'
      : 'Duplicate detected: this reference or code hash already exists on another submission.',
  });

  // 4. Amount reconciliation against authoritative order snapshot
  const amountOk = input.submittedAmountInr === input.expectedAmountInr;
  const diff = input.submittedAmountInr - input.expectedAmountInr;
  checks.push({
    check: 'Order Amount Match',
    passed: amountOk,
    detail: amountOk
      ? `Submitted INR ${input.submittedAmountInr.toLocaleString('en-IN')} matches order total exactly.`
      : `Submitted INR ${input.submittedAmountInr.toLocaleString('en-IN')} vs expected INR ${input.expectedAmountInr.toLocaleString('en-IN')} (${diff > 0 ? '+' : ''}${diff}).`,
  });

  // 5. Buyer transparency consent check
  checks.push({
    check: 'Transparency Consent',
    passed: input.consentAcknowledged,
    detail: input.consentAcknowledged
      ? 'Buyer acknowledged visibility and external verification terms.'
      : 'Missing explicit buyer disclosure acknowledgement.',
  });

  // 6. Existing approved submission guard
  const notAlreadyPaid = !input.existingApprovedOnOrder;
  checks.push({
    check: 'Order Settlement Guard',
    passed: notAlreadyPaid,
    detail: notAlreadyPaid
      ? 'No prior approved payment recorded on this order.'
      : 'Order already has an approved payment submission — review manually.',
  });

  // Score calculation (weighted 0-100)
  let score = 0;
  if (formatValid) score += 25;
  if (entropyOk) score += 15;
  if (uniqueOk) score += 25;
  if (amountOk) score += 20;
  if (input.consentAcknowledged) score += 10;
  if (notAlreadyPaid) score += 5;

  let status: AutoVerifyResult['status'] = 'auto_verified_format';
  if (!uniqueOk) {
    status = 'flagged_duplicate';
  } else if (!formatValid || !entropyOk) {
    status = 'format_invalid';
  } else if (!amountOk) {
    status = 'amount_mismatch';
  } else if (!input.consentAcknowledged || !notAlreadyPaid) {
    status = 'needs_manual_review';
  }

  return { status, score, checks };
}

export function sanitizeImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/api/uploads/') || trimmed.startsWith('/src/assets/images/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
