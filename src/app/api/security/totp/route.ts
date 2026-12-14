import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { base32Encode, base32Decode, normalizeRecoveryCode } from '@/lib/security-utils';

const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;
const BACKUP_HASH_PREFIX = 'ytl-2fa-backup-v1:';

function computeTotpCode(secretBase32: string, counter: number): string {
  const key = Buffer.from(base32Decode(secretBase32));
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % Math.pow(10, TOTP_DIGITS);
  return otp.toString().padStart(TOTP_DIGITS, '0');
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashBackupCode(rawCode: string): string {
  const norm = normalizeRecoveryCode(rawCode);
  return crypto
    .createHash('sha256')
    .update(`${BACKUP_HASH_PREFIX}${norm}`)
    .digest('hex');
}

function generateBackupCodes(count = 8): { plain: string[]; hashes: string[] } {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const plain: string[] = [];
  const hashes: string[] = [];

  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(8);
    let code = '';
    for (let j = 0; j < 8; j++) {
      code += alphabet[bytes[j] % alphabet.length];
    }
    const formatted = `${code.slice(0, 4)}-${code.slice(4)}`;
    plain.push(formatted);
    hashes.push(hashBackupCode(formatted));
  }
  return { plain, hashes };
}

function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPin(pin: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derivedHex = crypto.scryptSync(pin, salt, 32).toString('hex');
  return timingSafeStringEqual(derivedHex, expectedHex);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = typeof body?.action === 'string' ? body.action : '';

    if (action === 'setup') {
      const accountLabel =
        typeof body?.accountLabel === 'string' && body.accountLabel.trim()
          ? body.accountLabel.trim().slice(0, 120)
          : 'usuario@yotellevo';
      const issuer =
        typeof body?.issuer === 'string' && body.issuer.trim()
          ? body.issuer.trim().slice(0, 60)
          : 'YO TE LLEVO';

      const secret = base32Encode(crypto.randomBytes(20));
      const encodedIssuer = encodeURIComponent(issuer);
      const encodedLabel = encodeURIComponent(`${issuer}:${accountLabel}`);
      const otpauthUrl = `otpauth://totp/${encodedLabel}?secret=${secret}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
      const qrDataUrl = await QRCode.toDataURL(otpauthUrl, {
        width: 240,
        margin: 1,
        errorCorrectionLevel: 'M',
      });
      const backup = generateBackupCodes(8);

      return NextResponse.json({
        secret,
        otpauthUrl,
        qrDataUrl,
        backupCodes: backup.plain,
        backupCodeHashes: backup.hashes,
      });
    }

    if (action === 'regenerate_backup_codes') {
      const backup = generateBackupCodes(8);
      return NextResponse.json({
        backupCodes: backup.plain,
        backupCodeHashes: backup.hashes,
      });
    }

    if (action === 'verify') {
      const secret = typeof body?.secret === 'string' ? body.secret.trim() : '';
      const rawCode = typeof body?.code === 'string' ? body.code.trim() : '';
      const backupCodeHashes = Array.isArray(body?.backupCodeHashes)
        ? body.backupCodeHashes.filter((h: unknown): h is string => typeof h === 'string')
        : [];

      if (!rawCode) {
        return NextResponse.json({ valid: false, error: 'Código vacío.' }, { status: 400 });
      }

      const digitsOnly = rawCode.replace(/\s+/g, '');
      if (/^\d{6}$/.test(digitsOnly) && secret) {
        const nowStep = Math.floor(Date.now() / 1000 / TOTP_STEP_SECONDS);
        for (const offset of [-1, 0, 1]) {
          const expected = computeTotpCode(secret, nowStep + offset);
          if (timingSafeStringEqual(digitsOnly, expected)) {
            return NextResponse.json({ valid: true, method: 'totp' });
          }
        }
      }

      if (backupCodeHashes.length > 0) {
        const candidateHash = hashBackupCode(rawCode);
        for (let i = 0; i < backupCodeHashes.length; i++) {
          if (timingSafeStringEqual(candidateHash, backupCodeHashes[i])) {
            return NextResponse.json({
              valid: true,
              method: 'backup',
              usedBackupIndex: i,
            });
          }
        }
      }

      return NextResponse.json({ valid: false, error: 'Código de verificación incorrecto.' });
    }

    if (action === 'hash_pin') {
      const pin = typeof body?.pin === 'string' ? body.pin.trim() : '';
      if (!/^\d{4,6}$/.test(pin)) {
        return NextResponse.json(
          { error: 'El PIN debe tener entre 4 y 6 dígitos numéricos.' },
          { status: 400 }
        );
      }
      return NextResponse.json({ pinHash: hashPin(pin) });
    }

    if (action === 'verify_pin') {
      const pin = typeof body?.pin === 'string' ? body.pin.trim() : '';
      const pinHash = typeof body?.pinHash === 'string' ? body.pinHash.trim() : '';
      if (!/^\d{4,6}$/.test(pin) || !pinHash) {
        return NextResponse.json({ valid: false }, { status: 400 });
      }
      return NextResponse.json({ valid: verifyPin(pin, pinHash) });
    }

    return NextResponse.json({ error: 'Acción no soportada.' }, { status: 400 });
  } catch (error) {
    console.error('Security TOTP route error:', error);
    return NextResponse.json(
      { error: 'No se pudo procesar la operación de seguridad.' },
      { status: 500 }
    );
  }
}
