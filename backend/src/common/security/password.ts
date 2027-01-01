import { scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import bcrypt from 'bcryptjs';

const scrypt = promisify(scryptCallback);

const BCRYPT_SALT_ROUNDS = 12;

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
 * Hashes a password with bcrypt (per-user random salt, cost factor 12).
 */
export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
}

/**
 * Compares a plaintext password against a stored bcrypt hash (or legacy scrypt hash) in constant time.
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (/^\$2[aby]\$\d{2}\$/.test(storedHash)) {
    return bcrypt.compare(password, storedHash);
  }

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
