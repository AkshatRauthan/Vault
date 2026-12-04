import { Router } from 'express';

import { validate, keyManagementRateLimit } from '@shared';

import { KeyController } from './key.controller';
import { requireFreshAuth, requireSession } from '../session';
import {
    createKeyBodySchema,
    keyIdParamsSchema,
    publicKeyParamsSchema,
    revokeBodySchema,
    rotateBodySchema,
    updateKeyBodySchema,
} from './key.schema';

export const keyRouter: Router = Router();

// Public: for external verifiers
keyRouter.get(
	'/:keyId/versions/:keyVersion/public',
	validate({ params: publicKeyParamsSchema }),
	KeyController.getPublic
);

// Authenticated
keyRouter.get(
	'/me',
	requireSession,
	KeyController.listMine
);

keyRouter.patch(
	'/:keyId',
	requireSession,
	validate({ params: keyIdParamsSchema, body: updateKeyBodySchema }),
	KeyController.updateMetadata,
);

// Sensitive: also need a recent password confirmation (step-up)
keyRouter.post(
	'/',
	keyManagementRateLimit,
	requireSession,
	requireFreshAuth(),
	validate({ body: createKeyBodySchema }),
	KeyController.create,
);

keyRouter.post(
	'/rotate',
	keyManagementRateLimit,
	requireSession,
	requireFreshAuth(),
	validate({ body: rotateBodySchema }),
	KeyController.rotate
);

keyRouter.post(
	'/revoke',
	keyManagementRateLimit,
	requireSession,
	requireFreshAuth(),
	validate({ body: revokeBodySchema }),
	KeyController.revoke,
);