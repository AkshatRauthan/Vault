import multer from 'multer';
import { StatusCodes } from 'http-status-codes';
import type { Request, RequestHandler } from 'express';

import { CustomError, handle } from '@vault/shared';
import type { ISessionContext } from '@vault/modules/session';

import { OrganisationService } from './organisation.service';
import type {
    CreateDirectInviteBody,
    CreateInviteBody,
    CreateOrgBody,
    InvitationIdParams,
    JoinOrgBody,
    OrgInviteParams,
    OrgMemberParams,
    OrgParams,
    UpdateMemberRoleBody,
    UpdateOrgBody,
} from './organisation.schema';

const currentSession = (req: Request): ISessionContext => req.session as ISessionContext;

const logoUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 2 * 1024 * 1024 },
}).single('file');

export const OrganisationController: Record<string, RequestHandler> = {
    logoMiddleware: logoUpload as RequestHandler,

    listMine: handle(async (req, res) => {
        const organisations = await OrganisationService.listMine(currentSession(req).data.userId);
        res.status(StatusCodes.OK).json({ organisations });
    }),

    create: handle(async (req, res) => {
        const organisation = await OrganisationService.create(
            currentSession(req).data.userId,
            req.body as CreateOrgBody,
        );
        res.status(StatusCodes.CREATED).json({ organisation });
    }),

    getDetails: handle(async (req, res) => {
        const { orgId } = req.params as unknown as OrgParams;
        const details = await OrganisationService.getDetails(orgId, currentSession(req).data.userId);
        res.status(StatusCodes.OK).json(details);
    }),

    update: handle(async (req, res) => {
        const { orgId } = req.params as unknown as OrgParams;
        const organisation = await OrganisationService.update(
            orgId,
            currentSession(req).data.userId,
            req.body as UpdateOrgBody,
        );
        res.status(StatusCodes.OK).json({ organisation });
    }),

    uploadLogo: handle(async (req, res) => {
        if (!req.file) throw new CustomError('An image file is required', StatusCodes.BAD_REQUEST);
        const { orgId } = req.params as unknown as OrgParams;
        const organisation = await OrganisationService.uploadLogo(
            orgId,
            currentSession(req).data.userId,
            req.file.buffer,
        );
        res.status(StatusCodes.OK).json({ organisation });
    }),

    deleteLogo: handle(async (req, res) => {
        const { orgId } = req.params as unknown as OrgParams;
        const organisation = await OrganisationService.removeLogo(orgId, currentSession(req).data.userId);
        res.status(StatusCodes.OK).json({ organisation });
    }),

    getLogo: handle(async (req, res) => {
        const { orgId } = req.params as unknown as OrgParams;
        const { buffer, contentType } = await OrganisationService.getLogo(orgId);
        res.set('Content-Type', contentType);
        res.set('Cache-Control', 'public, max-age=3600');
        res.status(StatusCodes.OK).send(buffer);
    }),

    createInvite: handle(async (req, res) => {
        const { orgId } = req.params as unknown as OrgParams;
        const invite = await OrganisationService.createInvite(
            orgId,
            currentSession(req).data.userId,
            req.body as CreateInviteBody,
        );
        res.status(StatusCodes.CREATED).json({ invite });
    }),

    listInvites: handle(async (req, res) => {
        const { orgId } = req.params as unknown as OrgParams;
        const invites = await OrganisationService.listInvites(orgId, currentSession(req).data.userId);
        res.status(StatusCodes.OK).json({ invites });
    }),

    revokeInvite: handle(async (req, res) => {
        const { orgId, inviteId } = req.params as unknown as OrgInviteParams;
        await OrganisationService.revokeInvite(orgId, currentSession(req).data.userId, inviteId);
        res.status(StatusCodes.NO_CONTENT).end();
    }),

    joinByCode: handle(async (req, res) => {
        const { code } = req.body as JoinOrgBody;
        const organisation = await OrganisationService.joinByCode(currentSession(req).data.userId, code);
        res.status(StatusCodes.OK).json({ organisation });
    }),

    updateMemberRole: handle(async (req, res) => {
        const { orgId, memberUserId } = req.params as unknown as OrgMemberParams;
        const { role } = req.body as UpdateMemberRoleBody;
        await OrganisationService.updateMemberRole(orgId, currentSession(req).data.userId, memberUserId, role);
        res.status(StatusCodes.NO_CONTENT).end();
    }),

    removeMember: handle(async (req, res) => {
        const { orgId, memberUserId } = req.params as unknown as OrgMemberParams;
        await OrganisationService.removeMember(orgId, currentSession(req).data.userId, memberUserId);
        res.status(StatusCodes.NO_CONTENT).end();
    }),

    deleteOrganisation: handle(async (req, res) => {
        const { orgId } = req.params as unknown as OrgParams;
        await OrganisationService.deleteOrganisation(orgId, currentSession(req).data.userId);
        res.status(StatusCodes.NO_CONTENT).end();
    }),

    listActivity: handle(async (req, res) => {
        const { orgId } = req.params as unknown as OrgParams;
        const events = await OrganisationService.listAuditEvents(orgId, currentSession(req).data.userId);
        res.status(StatusCodes.OK).json({ events });
    }),

    createDirectInvite: handle(async (req, res) => {
        const { orgId } = req.params as unknown as OrgParams;
        const invite = await OrganisationService.createDirectInvite(
            orgId,
            currentSession(req).data.userId,
            req.body as CreateDirectInviteBody,
        );
        res.status(StatusCodes.CREATED).json({ invite });
    }),

    listIncomingInvitations: handle(async (req, res) => {
        const invitations = await OrganisationService.listIncomingInvitations(currentSession(req).data.userId);
        res.status(StatusCodes.OK).json({ invitations });
    }),

    acceptInvitation: handle(async (req, res) => {
        const { inviteId } = req.params as unknown as InvitationIdParams;
        const organisation = await OrganisationService.acceptInvitation(inviteId, currentSession(req).data.userId);
        res.status(StatusCodes.OK).json({ organisation });
    }),

    declineInvitation: handle(async (req, res) => {
        const { inviteId } = req.params as unknown as InvitationIdParams;
        await OrganisationService.declineInvitation(inviteId, currentSession(req).data.userId);
        res.status(StatusCodes.NO_CONTENT).end();
    }),
};
