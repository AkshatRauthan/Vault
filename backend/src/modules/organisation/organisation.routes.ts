import { Router } from 'express';

import { validate } from '@shared';
import { requireFreshAuth, requireSession } from '@vault/modules/session';

import { OrganisationController } from './organisation.controller';
import {
    createDirectInviteBodySchema,
    createInviteBodySchema,
    createOrgBodySchema,
    invitationIdParamsSchema,
    joinOrgBodySchema,
    orgInviteParamsSchema,
    orgMemberParamsSchema,
    orgParamsSchema,
    updateMemberRoleBodySchema,
    updateOrgBodySchema,
} from './organisation.schema';

export const organisationRouter: Router = Router();

organisationRouter.get(
    '/:orgId/logo',
    validate({ params: orgParamsSchema }),
    OrganisationController.getLogo,
);

organisationRouter.use(requireSession);

organisationRouter.get('/', OrganisationController.listMine);
organisationRouter.post('/', validate({ body: createOrgBodySchema }), OrganisationController.create);
organisationRouter.post('/join', validate({ body: joinOrgBodySchema }), OrganisationController.joinByCode);
organisationRouter.get('/invitations', OrganisationController.listIncomingInvitations);
organisationRouter.post(
    '/invitations/:inviteId/accept',
    validate({ params: invitationIdParamsSchema }),
    OrganisationController.acceptInvitation,
);
organisationRouter.post(
    '/invitations/:inviteId/decline',
    validate({ params: invitationIdParamsSchema }),
    OrganisationController.declineInvitation,
);

organisationRouter.get('/:orgId', validate({ params: orgParamsSchema }), OrganisationController.getDetails);
organisationRouter.get('/:orgId/activity', validate({ params: orgParamsSchema }), OrganisationController.listActivity);
organisationRouter.patch(
    '/:orgId',
    validate({ params: orgParamsSchema, body: updateOrgBodySchema }),
    OrganisationController.update,
);
organisationRouter.delete(
    '/:orgId',
    requireFreshAuth(),
    validate({ params: orgParamsSchema }),
    OrganisationController.deleteOrganisation,
);

organisationRouter.post(
    '/:orgId/logo',
    validate({ params: orgParamsSchema }),
    OrganisationController.logoMiddleware,
    OrganisationController.uploadLogo,
);
organisationRouter.delete(
    '/:orgId/logo',
    validate({ params: orgParamsSchema }),
    OrganisationController.deleteLogo,
);

organisationRouter.get('/:orgId/invites', validate({ params: orgParamsSchema }), OrganisationController.listInvites);
organisationRouter.post(
    '/:orgId/invites',
    validate({ params: orgParamsSchema, body: createInviteBodySchema }),
    OrganisationController.createInvite,
);
organisationRouter.post(
    '/:orgId/invites/direct',
    validate({ params: orgParamsSchema, body: createDirectInviteBodySchema }),
    OrganisationController.createDirectInvite,
);
organisationRouter.delete(
    '/:orgId/invites/:inviteId',
    validate({ params: orgInviteParamsSchema }),
    OrganisationController.revokeInvite,
);

organisationRouter.patch(
    '/:orgId/members/:memberUserId',
    validate({ params: orgMemberParamsSchema, body: updateMemberRoleBodySchema }),
    OrganisationController.updateMemberRole,
);
organisationRouter.delete(
    '/:orgId/members/:memberUserId',
    validate({ params: orgMemberParamsSchema }),
    OrganisationController.removeMember,
);
