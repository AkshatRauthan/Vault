import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function encodeBase32(buf: Buffer): string {
    let bits = 0;
    let value = 0;
    let output = '';
    for (const byte of buf) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    if (bits > 0) {
        output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
    }
    return output;
}

function decodeBase32(input: string): Buffer {
    const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
    let bits = 0;
    let value = 0;
    const out: number[] = [];
    for (const ch of clean) {
        const idx = BASE32_ALPHABET.indexOf(ch);
        if (idx === -1) continue;
        value = (value << 5) | idx;
        bits += 5;
        if (bits >= 8) {
            out.push((value >>> (bits - 8)) & 0xff);
            bits -= 8;
        }
    }
    return Buffer.from(out);
}

function hotp(secret: Buffer, counter: number): string {
    const counterBuf = Buffer.alloc(8);
    counterBuf.writeBigUInt64BE(BigInt(counter), 0);
    const hmac = createHmac('sha1', secret).update(counterBuf).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const code =
        ((hmac[offset] & 0x7f) << 24) |
        ((hmac[offset + 1] & 0xff) << 16) |
        ((hmac[offset + 2] & 0xff) << 8) |
        (hmac[offset + 3] & 0xff);
    return String(code % 1_000_000).padStart(6, '0');
}

export const TotpService = {
    generateSecret(): string {
        return encodeBase32(randomBytes(20));
    },

    buildOtpAuthUri(secret: string, accountLabel: string, issuer = 'Vault'): string {
        const label = encodeURIComponent(`${issuer}:${accountLabel}`);
        const iss = encodeURIComponent(issuer);
        return `otpauth://totp/${label}?secret=${secret}&issuer=${iss}&algorithm=SHA1&digits=6&period=30`;
    },

    verifyCode(secret: string, rawCode: string, windowSteps = 1): boolean {
        const code = rawCode.trim();
        if (!/^\d{6}$/.test(code)) return false;
        const secretBuf = decodeBase32(secret);
        if (secretBuf.length === 0) return false;
        const currentStep = Math.floor(Date.now() / 1000 / 30);
        const targetBuf = Buffer.from(code, 'utf8');
        for (let offset = -windowSteps; offset <= windowSteps; offset++) {
            const candidate = Buffer.from(hotp(secretBuf, currentStep + offset), 'utf8');
            if (candidate.length === targetBuf.length && timingSafeEqual(candidate, targetBuf)) {
                return true;
            }
        }
        return false;
    },
};
