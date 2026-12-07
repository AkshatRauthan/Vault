import { Router } from 'express';

import { signRateLimit, validate } from '@shared';
import { requireFreshAuth, requireSession } from '@vault/modules/session';

import { CosignController } from './cosign.controller';
import {
    cosignRequestParamsSchema,
    cosignVersionParamsSchema,
    createSignatureRequestBodySchema,
} from './cosign.schema';

export const cosignRouter: Router = Router();

cosignRouter.use(requireSession);

cosignRouter.get('/inbox', CosignController.listInbox);
cosignRouter.get(
    '/versions/:documentId/:versionId',
    validate({ params: cosignVersionParamsSchema }),
    CosignController.listForVersion,
);
cosignRouter.post(
    '/requests',
    validate({ body: createSignatureRequestBodySchema }),
    CosignController.createRequest,
);
cosignRouter.post(
    '/requests/:requestId/sign',
    signRateLimit,
    requireFreshAuth(),
    validate({ params: cosignRequestParamsSchema }),
    CosignController.signRequest,
);
cosignRouter.post(
    '/requests/:requestId/decline',
    validate({ params: cosignRequestParamsSchema }),
    CosignController.declineRequest,
);
cosignRouter.delete(
    '/requests/:requestId',
    validate({ params: cosignRequestParamsSchema }),
    CosignController.cancelRequest,
);
cosignRouter.post(
    '/requests/:requestId/remind',
    validate({ params: cosignRequestParamsSchema }),
    CosignController.remindRequest,
);
