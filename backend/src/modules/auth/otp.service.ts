import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { StatusCodes } from 'http-status-codes';

import { CustomError } from '@shared';
import { ServerConfig } from '@vault/config';
import { VaultCache } from '@vault/infra/cache';

const OTP_TTL_SECONDS = 600; // 10 minutes
const OTP_COOLDOWN_SECONDS = 60;
const MAX_OTP_ATTEMPTS = 5;

interface StoredOtp {
    hash: string;
    attempts: number;
}

const otpKey = (userId: string): string => `email-otp:${userId}`;
const cooldownKey = (userId: string): string => `email-otp-cooldown:${userId}`;

const hashOtp = (userId: string, otp: string): string =>
    createHmac('sha256', ServerConfig.CSRF_TOKEN_SECRET).update(`${userId}:${otp}`).digest('hex');

export const OtpService = {
    ttlSeconds: OTP_TTL_SECONDS,
    ttlMinutes: Math.round(OTP_TTL_SECONDS / 60),

    async issue(userId: string): Promise<string> {
        const remainingCooldown = await VaultCache.ttl(cooldownKey(userId));
        if (remainingCooldown > 0) {
            throw new CustomError(
                `Please wait ${remainingCooldown}s before requesting another verification code`,
                StatusCodes.TOO_MANY_REQUESTS,
            );
        }

        const otp = randomInt(100_000, 1_000_000).toString();
        const record: StoredOtp = { hash: hashOtp(userId, otp), attempts: 0 };

        await Promise.all([
            VaultCache.set(otpKey(userId), record, OTP_TTL_SECONDS),
            VaultCache.set(cooldownKey(userId), 1, OTP_COOLDOWN_SECONDS),
        ]);
        return otp;
    },

    async verify(userId: string, otp: string): Promise<void> {
        const key = otpKey(userId);
        const stored = await VaultCache.get<StoredOtp>(key);
        if (!stored) {
            throw new CustomError('Verification code expired or not requested', StatusCodes.BAD_REQUEST);
        }

        const expected = Buffer.from(stored.hash, 'hex');
        const actual = Buffer.from(hashOtp(userId, otp), 'hex');
        const matches = expected.length === actual.length && timingSafeEqual(expected, actual);

        if (!matches) {
            const nextAttempts = stored.attempts + 1;
            if (nextAttempts >= MAX_OTP_ATTEMPTS) {
                await VaultCache.invalidate(key);
                throw new CustomError('Too many invalid attempts. Request a new verification code.', StatusCodes.TOO_MANY_REQUESTS);
            }
            const remainingTtl = await VaultCache.ttl(key);
            await VaultCache.set(key, { hash: stored.hash, attempts: nextAttempts }, remainingTtl > 0 ? remainingTtl : OTP_TTL_SECONDS);
            throw new CustomError('Invalid verification code', StatusCodes.BAD_REQUEST);
        }

        await Promise.all([VaultCache.invalidate(key), VaultCache.invalidate(cooldownKey(userId))]);
    },
};
