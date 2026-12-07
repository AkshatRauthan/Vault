export { healthRouter } from './health.routes';
export { HealthService } from './health.service';
export { metricsHandler, metricsMiddleware, documentOpsTotal } from './metrics';
export type { IHealthReport, HealthStatus, DependencyState } from './health.types';