import { Router } from 'express';

import { validate, authRateLimit } from '@shared';
import { requireSession } from '@vault/modules/session';

import { AuthController } from './auth.controller';
import { changePasswordBodySchema, loginBodySchema, reauthBodySchema, registerBodySchema, sessionRefParamsSchema, totpDisableBodySchema, totpEnableBodySchema, verifyEmailOtpBodySchema } from './auth.schema';

export const authRouter: Router = Router();


// No Authentication needed
authRouter.post(
    '/register',
	authRateLimit,
    validate({ body: registerBodySchema }),
    AuthController.register
);

authRouter.post(
    '/login',
	authRateLimit,
    validate({ body: loginBodySchema }),
    AuthController.login
);


// Idempotent: works with or without a session
authRouter.post(
    '/logout',
    AuthController.logout
);


// Authenticated: strict authentication needed
authRouter.use(requireSession);

authRouter.post(
    '/logout-all',
    AuthController.logoutAll
);

authRouter.post(
    '/reauth',
	authRateLimit,
    validate({ body: reauthBodySchema }),
    AuthController.reauth
);

authRouter.post(
    '/change-password',
	authRateLimit,
    validate({ body: changePasswordBodySchema }),
    AuthController.changePassword,
);

authRouter.get(
    '/me',
    AuthController.getMe
);

authRouter.get(
    '/sessions',
    AuthController.listSessions
);

authRouter.delete(
    '/sessions/:ref',
    validate({ params: sessionRefParamsSchema }),
    AuthController.revokeSession,
);

authRouter.post(
    '/verify-email/send',
    authRateLimit,
    AuthController.sendVerificationOtp,
);

authRouter.post(
    '/verify-email/confirm',
    authRateLimit,
    validate({ body: verifyEmailOtpBodySchema }),
    AuthController.confirmVerificationOtp,
);

authRouter.post('/totp/setup', authRateLimit, AuthController.setupTotp);
authRouter.post('/totp/enable', authRateLimit, validate({ body: totpEnableBodySchema }), AuthController.enableTotp);
authRouter.post('/totp/disable', authRateLimit, validate({ body: totpDisableBodySchema }), AuthController.disableTotp);