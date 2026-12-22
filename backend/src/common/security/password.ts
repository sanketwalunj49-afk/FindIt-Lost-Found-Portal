import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);

const SALT_BYTES = 16;
const KEY_LENGTH = 64;

export interface PasswordValidationResult {
  valid: boolean;
  reasons: string[];
}

/**
 * Enforces FR-AUTH-04 password policy: minimum 8 characters, uppercase, lowercase, and number.
 */
export function validatePasswordPolicy(password: string): PasswordValidationResult {
  const reasons: string[] = [];

  if (password.length < 8) {
    reasons.push('Password must be at least 8 characters long');
  }
  if (!/[A-Z]/.test(password)) {
    reasons.push('Password must include at least one uppercase letter');
  }
  if (!/[a-z]/.test(password)) {
    reasons.push('Password must include at least one lowercase letter');
  }
  if (!/[0-9]/.test(password)) {
    reasons.push('Password must include at least one number');
  }

  return {
    valid: reasons.length === 0,
    reasons,
  };
}

/**
 * Hashes a password with a per-user random salt using Node.js scrypt.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES).toString('hex');
  const derivedKey = (await scrypt(password, salt, KEY_LENGTH)) as Buffer;
  return `scrypt$${salt}$${derivedKey.toString('hex')}`;
}

/**
 * Compares a plaintext password against a stored scrypt hash in constant time.
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }

  const salt = parts[1];
  const expectedHex = parts[2];
  if (!salt || !expectedHex) {
    return false;
  }

  const expectedBuffer = Buffer.from(expectedHex, 'hex');
  const derivedKey = (await scrypt(password, salt, expectedBuffer.length)) as Buffer;

  if (derivedKey.length !== expectedBuffer.length) {
    return false;
  }

  return timingSafeEqual(derivedKey, expectedBuffer);
}
