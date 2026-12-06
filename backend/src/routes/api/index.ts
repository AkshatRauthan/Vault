import { Router } from 'express';

import { keyRouter } from '@vault/modules/keys';
import { authRouter } from '@vault/modules/auth';
import { userRouter } from '@vault/modules/user';
import { documentRouter } from '@vault/modules/document';
import { organisationRouter } from '@vault/modules/organisation';
import { cosignRouter } from '@vault/modules/cosign';


const router: Router = Router();

router.use(
    "/auth",
    authRouter
);

router.use(
    '/users',
    userRouter
);

router.use(
    '/documents',
    documentRouter
);

router.use(
    '/keys',
    keyRouter
);

router.use(
    '/organisations',
    organisationRouter
);

router.use(
    '/cosign',
    cosignRouter
);

export default router;