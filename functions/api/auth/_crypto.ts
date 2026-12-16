const PBKDF2_ITERATIONS = 100000;
const LINK_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function constantTimeHexEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    const aByte = i < aBytes.length ? aBytes[i] : 0;
    const bByte = i < bBytes.length ? bBytes[i] : 0;
    diff |= aByte ^ bByte;
  }
  return diff === 0;
}

export function normalizeLoginIdentifier(raw: string): string {
  return raw
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .trim()
    .toLowerCase();
}

export function validateLoginIdentifier(normalized: string): string | null {
  if (normalized.length < 3 || normalized.length > 100) {
    return 'شناسه ورود (ایمیل، موبایل یا نام کاربری) باید بین ۳ تا ۱۰۰ کاراکتر باشد.';
  }
  if (/\s/.test(normalized)) {
    return 'شناسه ورود نباید شامل فاصله باشد.';
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
    return 'رمز عبور باید بین ۶ تا ۱۲۸ کاراکتر باشد.';
  }
  return null;
}

export function normalizeDeviceLinkCode(raw: string): string {
  return raw
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function generateSaltHex(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function hashPasswordPBKDF2(
  password: string,
  saltHex: string
): Promise<string> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const saltBytes = hexToBytes(saltHex);
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(derived));
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(input)
  );
  return bytesToHex(new Uint8Array(digest));
}

function generateUnbiasedCode(length: number): string {
  const alphabetLen = LINK_CODE_ALPHABET.length; // 30
  const maxValidByte = Math.floor(256 / alphabetLen) * alphabetLen; // 240
  let out = '';
  const buf = new Uint8Array(length * 2);
  while (out.length < length) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && out.length < length; i++) {
      if (buf[i] < maxValidByte) {
        out += LINK_CODE_ALPHABET[buf[i] % alphabetLen];
      }
    }
  }
  return out;
}

export function generateFormattedLinkCode(): { raw: string; formatted: string } {
  const raw = generateUnbiasedCode(8);
  return {
    raw,
    formatted: `${raw.slice(0, 4)}-${raw.slice(4)}`,
  };
}

export function normalizeRecoveryCode(raw: string): string {
  return raw
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Generates a high-entropy 12-character emergency recovery code (XXXX-XXXX-XXXX, ~59 bits entropy).
 */
export function generateFormattedRecoveryCode(): {
  raw: string;
  formatted: string;
} {
  const raw = generateUnbiasedCode(12);
  return {
    raw,
    formatted: `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`,
  };
}

/**
 * Generates a strong, human-readable temporary password for admin password resets (XXXXX-XXXXX, ~49 bits entropy).
 */
export function generateTemporaryPassword(): string {
  const raw = generateUnbiasedCode(10);
  return `${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
}
