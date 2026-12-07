import { Router } from 'express';

import { signRateLimit, verifyRateLimit } from '@shared';
import { DocumentController } from './document.controller';
import { requireFreshAuth, requireSession } from '@vault/modules/session';

export const documentRouter: Router = Router();

// Authenticated: uploading and signing is a sensitive action (step-up required).
documentRouter.post(
    '/',
	signRateLimit,
    requireSession,
    requireFreshAuth(),
    DocumentController.uploadMiddleware,
    DocumentController.upload,
);

documentRouter.get(
    '/',
    requireSession,
    DocumentController.listMine
);

documentRouter.get(
    '/:documentId/versions',
    requireSession,
    DocumentController.listVersions
);

documentRouter.get(
    '/:documentId/versions/:versionId/download',
    requireSession,
    DocumentController.download
);

documentRouter.get(
    '/:documentId/versions/:versionId/verifications',
    requireSession,
    DocumentController.listVerifications
);

documentRouter.patch(
    '/:documentId/versions/:versionId/labels',
    requireSession,
    DocumentController.updateLabels
);

documentRouter.delete(
    '/:documentId',
    requireSession,
    requireFreshAuth(),
    DocumentController.deleteDocument,
);

documentRouter.delete(
    '/:documentId/versions/:versionId',
    requireSession,
    requireFreshAuth(),
    DocumentController.deleteVersion,
);

// Public: a proof must be inspectable and verifiable by anyone holding it, without a Vault account.
documentRouter.post(
    '/verify-embedded',
    verifyRateLimit,
    DocumentController.verifyMiddleware,
    DocumentController.verifyEmbedded,
);

documentRouter.get(
    '/:documentId/versions/:versionId/proof',
    DocumentController.getProof
);

documentRouter.post(
    '/:documentId/versions/:versionId/verify',
	verifyRateLimit,
    DocumentController.verifyMiddleware,
    DocumentController.verify,
);