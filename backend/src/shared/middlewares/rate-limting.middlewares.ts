import type { Request } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { StatusCodes } from 'http-status-codes';
import { CustomError } from '../errors';

/**
 * In-memory per-process limiting (express-rate-limit's default store). Correct for a single backend
 * instance; if Vault ever runs more than one process behind a load balancer, these need a shared store
 * (e.g. a Redis-backed one, reusing the existing VaultCache client) or limits will be effectively
 * multiplied by the instance count.
 */

const isLocalOrDev = (): boolean => {
    const env = (process.env.NODE_ENV ?? 'development').toLowerCase();
    return env === 'development' || env === 'local' || env === 'test';
};

const commonOptions = {
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => isLocalOrDev(),
    // IPv6-safe key: groups by subnet instead of the full address, so one IPv6 client can't sidestep
    // the limit by cycling through addresses within its own allocated block. ipKeyGenerator takes the
    // IP itself (not the request), so it has to be wrapped rather than passed directly.
    keyGenerator: (req: Request): string => ipKeyGenerator(req.ip ?? 'unknown'),
};

/** Global, generous baseline applied to every request. Mount first, right after CORS. */
export const globalRateLimit = rateLimit({
    ...commonOptions,
    windowMs: 15 * 60 * 1000,
    limit: 300,
    message: 'Too many requests. Try again later.',
    handler: (_req, _res, next) => next(new CustomError('Too many requests. Try again later.', StatusCodes.TOO_MANY_REQUESTS)),
});

/** Login, register, reauth, change-password: brute-force and credential-stuffing resistance. */
export const authRateLimit = rateLimit({
    ...commonOptions,
    windowMs: 15 * 60 * 1000,
    limit: 10,
    handler: (_req, _res, next) =>
        next(new CustomError('Too many authentication attempts. Try again later.', StatusCodes.TOO_MANY_REQUESTS)),
});

/** Document upload+sign: expensive (preflight parsing, OpenBao signing), so capped tightly. */
export const signRateLimit = rateLimit({
    ...commonOptions,
    windowMs: 60 * 60 * 1000,
    limit: 30,
    handler: (_req, _res, next) =>
        next(new CustomError('Too many document uploads. Try again later.', StatusCodes.TOO_MANY_REQUESTS)),
});

/** Verification is public (no session), so it needs its own cap independent of a logged-in user. */
export const verifyRateLimit = rateLimit({
    ...commonOptions,
    windowMs: 15 * 60 * 1000,
    limit: 60,
    handler: (_req, _res, next) =>
        next(new CustomError('Too many verification requests. Try again later.', StatusCodes.TOO_MANY_REQUESTS)),
});

/** Key rotation/revocation: sensitive and infrequent in normal use. */
export const keyManagementRateLimit = rateLimit({
    ...commonOptions,
    windowMs: 60 * 60 * 1000,
    limit: 10,
    handler: (_req, _res, next) =>
        next(new CustomError('Too many key operations. Try again later.', StatusCodes.TOO_MANY_REQUESTS)),
});