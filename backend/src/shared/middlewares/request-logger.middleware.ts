import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { Logger } from '../utils/logger.utils';

/**
 * Assigns a short `x-request-id` if missing and logs a single concise summary line
 * when each HTTP request finishes. Health checks are logged at `debug` to avoid noise.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
    const start = process.hrtime.bigint();
    const existingId = req.headers['x-request-id'];
    const requestId =
        typeof existingId === 'string' && existingId.trim()
            ? existingId.trim()
            : randomUUID().slice(0, 8);

    req.headers['x-request-id'] = requestId;
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
        const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
        const path = req.originalUrl || req.url;
        const statusCode = res.statusCode;
        const userId = req.session?.data?.userId;

        const meta = {
            requestId,
            method: req.method,
            path,
            statusCode,
            durationMs: Math.round(durationMs * 10) / 10,
            ...(userId ? { userId } : {}),
        };

        if (path.startsWith('/api/health') && statusCode < 400) {
            Logger.debug('HTTP request', meta);
        } else if (statusCode >= 500) {
            Logger.error('HTTP request', meta);
        } else if (statusCode >= 400) {
            Logger.warn('HTTP request', meta);
        } else {
            Logger.info('HTTP request', meta);
        }
    });

    next();
}
