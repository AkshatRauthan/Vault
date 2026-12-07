import type { NextFunction, Request, Response } from 'express';
import client from 'prom-client';

const register = new client.Registry();
register.setDefaultLabels({ service: process.env.SERVICE_NAME || 'backend@vault' });

client.collectDefaultMetrics({ register, prefix: 'vault_node_' });

export const httpRequestsTotal = new client.Counter({
    name: 'vault_http_requests_total',
    help: 'Total HTTP requests processed by Vault API',
    labelNames: ['method', 'route', 'status'] as const,
    registers: [register],
});

export const httpRequestDurationSeconds = new client.Histogram({
    name: 'vault_http_request_duration_seconds',
    help: 'HTTP request latency in seconds',
    labelNames: ['method', 'route', 'status'] as const,
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    registers: [register],
});

export const documentOpsTotal = new client.Counter({
    name: 'vault_document_operations_total',
    help: 'Total cryptographic document signing & verification operations',
    labelNames: ['operation', 'media_type', 'outcome'] as const,
    registers: [register],
});

function normalizeMetricsRoute(req: Request): string {
    if (req.route?.path) {
        return `${req.baseUrl || ''}${req.route.path}`;
    }
    return req.path
        .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:id')
        .replace(/\/doc_[a-zA-Z0-9_-]+/g, '/:documentId')
        .replace(/\/ver_[a-zA-Z0-9_-]+/g, '/:versionId');
}

export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
    if (req.path === '/metrics') {
        next();
        return;
    }
    const start = process.hrtime.bigint();
    res.on('finish', () => {
        const elapsedSec = Number(process.hrtime.bigint() - start) / 1e9;
        const route = normalizeMetricsRoute(req);
        const status = String(res.statusCode);
        httpRequestsTotal.inc({ method: req.method, route, status });
        httpRequestDurationSeconds.observe({ method: req.method, route, status }, elapsedSec);
    });
    next();
}

export async function metricsHandler(_req: Request, res: Response): Promise<void> {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
}
