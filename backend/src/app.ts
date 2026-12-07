import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { StatusCodes } from 'http-status-codes';
import express, { Application, Request, Response, NextFunction } from 'express';

import appRoutes from '@vault/routes';
import { CorsConfig, ServerConfig } from '@vault/config';
import { ErrorHandler, CustomError, globalRateLimit, requestLogger } from '@vault/shared';

import { healthRouter, metricsHandler, metricsMiddleware } from '@vault/modules/health';
import { sessionLoader, csrfProtection } from '@vault/modules/session';

const app: Application = express();

app.use(helmet());
app.use(CorsConfig);
app.use(metricsMiddleware);
app.use(requestLogger);
app.get('/metrics', metricsHandler);
app.use(globalRateLimit);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use('/api/health', healthRouter);

app.use(cookieParser(ServerConfig.SESSION_COOKIE_SECRET));
app.use(sessionLoader);
app.use(csrfProtection);

app.use("/api", appRoutes);

app.use((req: Request, _res: Response, next: NextFunction) => {
    next(new CustomError(
        `Route ${req.method} ${req.originalUrl} not found`,
        StatusCodes.NOT_FOUND
    ));
});

app.use(ErrorHandler);

export default app;