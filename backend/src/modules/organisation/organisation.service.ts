import { randomBytes } from 'node:crypto';
import { StatusCodes } from 'http-status-codes';

import { CustomError, Logger } from '@shared';
import { deleteDocument, detectImageContentType, downloadAsset, uploadAsset } from '@vault/infra/storage';
import { UsersService } from '@vault/modules/user';

import { OrganisationRepository } from './organisation.repository';
import type { IOrganisation } from './organisation.model';
import type { IOrgInvite } from './org-invite.model';
import type {
    IOrgAuditEventView,
    IOrgInviteView,
    IOrgMemberView,
    IPublicOrganisation,
    OrgAuditAction,
    OrgRole,
} from './organisation.types';

const MONGO_DUPLICATE_KEY_CODE = 11000;

const isDuplicateKeyError = (err: unknown): boolean =>
    typeof err === 'object' && err !== null && (err as { code?: number }).code === MONGO_DUPLICATE_KEY_CODE;

const buildLogoUrl = (org: IOrganisation): string | undefined =>
    org.logoPath ? `/api/organisations/${org.orgId}/logo?v=${org.logoUpdatedAt?.getTime() ?? 0}` : undefined;

const toPublicOrg = (org: IOrganisation, role: OrgRole, memberCount: number): IPublicOrganisation => ({
    orgId: org.orgId,
    name: org.name,
    slug: org.slug,
    ...(org.description ? { description: org.description } : {}),
    ...(org.logoPath ? { logoUrl: buildLogoUrl(org) } : {}),
    role,
    memberCount,
    createdAt: org.createdAt,
    updatedAt: org.updatedAt,
});

const toInviteView = (invite: IOrgInvite): IOrgInviteView => ({
    inviteId: invite._id,
    orgId: invite.orgId,
    code: invite.code,
    role: invite.role,
    expiresAt: invite.expiresAt,
    ...(invite.maxUses !== undefined ? { maxUses: invite.maxUses } : {}),
    usesCount: invite.usesCount,
    createdAt: invite.createdAt,
});

const requireRole = async (orgId: string, userId: string, allowed: OrgRole[]): Promise<OrgRole> => {
    const membership = await OrganisationRepository.findMembership(orgId, userId);
    if (!membership) throw new CustomError('Organisation not found', StatusCodes.NOT_FOUND);
    if (!allowed.includes(membership.role)) {
        throw new CustomError('You do not have permission to perform this action', StatusCodes.FORBIDDEN);
    }
    return membership.role;
};

export const OrganisationService = {
    requireRole,

    async isMember(orgId: string, userId: string): Promise<boolean> {
        return (await OrganisationRepository.findMembership(orgId, userId)) !== null;
    },

    async getPublicAttribution(orgId: string): Promise<{ orgId: string; name: string; slug: string; logoUrl?: string } | null> {
        const org = await OrganisationRepository.findOrgById(orgId);
        if (!org) return null;
        return {
            orgId: org.orgId,
            name: org.name,
            slug: org.slug,
            ...(org.logoPath ? { logoUrl: buildLogoUrl(org) } : {}),
        };
    },

    async recordAudit(input: {
        orgId: string;
        actorUserId: string;
        action: OrgAuditAction;
        targetId?: string;
        detail?: string;
    }): Promise<void> {
        try {
            await OrganisationRepository.addAuditEvent(input);
        } catch (err) {
            Logger.warn('Failed to record organisation audit event', {
                orgId: input.orgId,
                action: input.action,
                error: err instanceof Error ? err.message : String(err),
            });
        }
    },

    async listAuditEvents(orgId: string, userId: string): Promise<IOrgAuditEventView[]> {
        await requireRole(orgId, userId, ['owner', 'admin', 'member', 'viewer']);
        const events = await OrganisationRepository.listAuditEvents(orgId, 50);
        const uniqueActorIds = [...new Set(events.map((e) => e.actorUserId))];
        const users = await Promise.all(uniqueActorIds.map((id) => UsersService.findUserById(id)));
        const userMap = new Map(users.filter((u): u is NonNullable<typeof u> => u !== null).map((u) => [u.userId, u]));
        return events.map((e) => {
            const actor = userMap.get(e.actorUserId);
            return {
                eventId: e._id,
                orgId: e.orgId,
                actorUserId: e.actorUserId,
                actorName: actor?.name ?? 'Unknown user',
                actorTag: actor?.tag ?? 'unknown',
                ...(actor?.avatarUrl ? { actorAvatarUrl: actor.avatarUrl } : {}),
                action: e.action,
                ...(e.targetId ? { targetId: e.targetId } : {}),
                ...(e.detail ? { detail: e.detail } : {}),
                createdAt: e.createdAt,
            };
        });
    },

    async listMine(userId: string): Promise<IPublicOrganisation[]> {
        const memberships = await OrganisationRepository.listMembershipsForUser(userId);
        if (memberships.length === 0) return [];
        const orgIds = memberships.map((m) => m.orgId);
        const [orgs, counts] = await Promise.all([
            OrganisationRepository.findOrgsByIds(orgIds),
            OrganisationRepository.countMembersForOrgs(orgIds),
        ]);
        const orgMap = new Map(orgs.map((o) => [o.orgId, o]));
        return memberships
            .map((m) => {
                const org = orgMap.get(m.orgId);
                return org ? toPublicOrg(org, m.role, counts.get(m.orgId) ?? 1) : null;
            })
            .filter((item): item is IPublicOrganisation => item !== null);
    },

    async create(userId: string, input: { name: string; slug: string; description?: string }): Promise<IPublicOrganisation> {
        let org: IOrganisation;
        try {
            org = await OrganisationRepository.createOrg({
                name: input.name,
                slug: input.slug,
                ...(input.description ? { description: input.description } : {}),
                createdBy: userId,
            });
        } catch (err) {
            if (isDuplicateKeyError(err)) {
                throw new CustomError('Organisation handle (slug) is already taken', StatusCodes.CONFLICT);
            }
            throw err;
        }
        await OrganisationRepository.addMembership(org.orgId, userId, 'owner');
        Logger.info('Organisation created', { orgId: org.orgId, slug: org.slug, createdBy: userId });
        await this.recordAudit({ orgId: org.orgId, actorUserId: userId, action: 'organisation.created', detail: org.name });
        return toPublicOrg(org, 'owner', 1);
    },

    async getDetails(orgId: string, userId: string): Promise<{ organisation: IPublicOrganisation; members: IOrgMemberView[] }> {
        const role = await requireRole(orgId, userId, ['owner', 'admin', 'member', 'viewer']);
        const org = await OrganisationRepository.findOrgById(orgId);
        if (!org) throw new CustomError('Organisation not found', StatusCodes.NOT_FOUND);

        const memberships = await OrganisationRepository.listMembershipsForOrg(orgId);
        const users = await Promise.all(memberships.map((m) => UsersService.findUserById(m.userId)));
        const members: IOrgMemberView[] = memberships.map((m, i) => {
            const u = users[i];
            return {
                userId: m.userId,
                name: u?.name ?? 'Unknown user',
                tag: u?.tag ?? 'unknown',
                ...(u?.avatarUrl ? { avatarUrl: u.avatarUrl } : {}),
                role: m.role,
                joinedAt: m.createdAt,
            };
        });

        return {
            organisation: toPublicOrg(org, role, members.length),
            members,
        };
    },

    async update(orgId: string, userId: string, patch: { name?: string; description?: string }): Promise<IPublicOrganisation> {
        const role = await requireRole(orgId, userId, ['owner', 'admin']);
        const updated = await OrganisationRepository.updateOrg(orgId, patch);
        if (!updated) throw new CustomError('Organisation not found', StatusCodes.NOT_FOUND);
        const counts = await OrganisationRepository.countMembersForOrgs([orgId]);
        Logger.info('Organisation updated', { orgId, userId });
        return toPublicOrg(updated, role, counts.get(orgId) ?? 1);
    },

    async uploadLogo(orgId: string, userId: string, imageBuffer: Buffer): Promise<IPublicOrganisation> {
        const role = await requireRole(orgId, userId, ['owner', 'admin']);
        const contentType = detectImageContentType(imageBuffer);
        if (!contentType) {
            throw new CustomError('Logo must be a PNG, JPEG, or WebP image', StatusCodes.BAD_REQUEST);
        }
        const logoPath = `logos/orgs/${orgId}`;
        await uploadAsset(logoPath, imageBuffer, contentType);
        const updated = await OrganisationRepository.updateLogo(orgId, logoPath);
        if (!updated) throw new CustomError('Organisation not found', StatusCodes.NOT_FOUND);
        const counts = await OrganisationRepository.countMembersForOrgs([orgId]);
        Logger.info('Organisation logo updated', { orgId, userId });
        return toPublicOrg(updated, role, counts.get(orgId) ?? 1);
    },

    async removeLogo(orgId: string, userId: string): Promise<IPublicOrganisation> {
        const role = await requireRole(orgId, userId, ['owner', 'admin']);
        const existing = await OrganisationRepository.findOrgById(orgId);
        if (!existing) throw new CustomError('Organisation not found', StatusCodes.NOT_FOUND);
        if (existing.logoPath) {
            await deleteDocument(existing.logoPath);
        }
        const updated = await OrganisationRepository.clearLogo(orgId);
        if (!updated) throw new CustomError('Organisation not found', StatusCodes.NOT_FOUND);
        const counts = await OrganisationRepository.countMembersForOrgs([orgId]);
        Logger.info('Organisation logo removed', { orgId, userId });
        return toPublicOrg(updated, role, counts.get(orgId) ?? 1);
    },

    async getLogo(orgId: string): Promise<{ buffer: Buffer; contentType: string }> {
        const org = await OrganisationRepository.findOrgById(orgId);
        if (!org || !org.logoPath) {
            throw new CustomError('Organisation logo not found', StatusCodes.NOT_FOUND);
        }
        return downloadAsset(org.logoPath);
    },

    async createInvite(
        orgId: string,
        userId: string,
        input: { role: Exclude<OrgRole, 'owner'>; expiresInHours: number; maxUses?: number },
    ): Promise<IOrgInviteView> {
        await requireRole(orgId, userId, ['owner', 'admin']);
        const code = randomBytes(9).toString('base64url');
        const expiresAt = new Date(Date.now() + input.expiresInHours * 3600 * 1000);
        const invite = await OrganisationRepository.createInvite({
            orgId,
            code,
            role: input.role,
            createdBy: userId,
            expiresAt,
            ...(input.maxUses !== undefined ? { maxUses: input.maxUses } : {}),
        });
        Logger.info('Organisation invite created', { orgId, inviteId: invite._id, role: input.role, createdBy: userId });
        return toInviteView(invite);
    },

    async listInvites(orgId: string, userId: string): Promise<IOrgInviteView[]> {
        await requireRole(orgId, userId, ['owner', 'admin']);
        const invites = await OrganisationRepository.listInvites(orgId);
        return invites.map(toInviteView);
    },

    async revokeInvite(orgId: string, userId: string, inviteId: string): Promise<void> {
        await requireRole(orgId, userId, ['owner', 'admin']);
        const deleted = await OrganisationRepository.deleteInvite(orgId, inviteId);
        if (!deleted) throw new CustomError('Invite not found', StatusCodes.NOT_FOUND);
        Logger.info('Organisation invite revoked', { orgId, inviteId, userId });
    },

    async joinByCode(userId: string, rawCode: string): Promise<IPublicOrganisation> {
        const code = rawCode.trim();
        const invite = await OrganisationRepository.findInviteByCode(code);
        if (!invite) {
            throw new CustomError('Invalid invite code', StatusCodes.NOT_FOUND);
        }
        if (invite.expiresAt.getTime() <= Date.now()) {
            throw new CustomError('This invite has expired', StatusCodes.GONE);
        }
        if (invite.maxUses !== undefined && invite.usesCount >= invite.maxUses) {
            throw new CustomError('This invite has reached its maximum uses', StatusCodes.GONE);
        }

        const existing = await OrganisationRepository.findMembership(invite.orgId, userId);
        if (existing) {
            throw new CustomError('You are already a member of this organisation', StatusCodes.CONFLICT);
        }

        const org = await OrganisationRepository.findOrgById(invite.orgId);
        if (!org) throw new CustomError('Organisation not found', StatusCodes.NOT_FOUND);

        await OrganisationRepository.addMembership(invite.orgId, userId, invite.role);
        await OrganisationRepository.incrementInviteUses(invite._id);
        const counts = await OrganisationRepository.countMembersForOrgs([invite.orgId]);
        Logger.info('User joined organisation', { orgId: invite.orgId, userId, role: invite.role });
        await this.recordAudit({ orgId: invite.orgId, actorUserId: userId, action: 'member.joined', detail: `Role: ${invite.role}` });
        return toPublicOrg(org, invite.role, counts.get(invite.orgId) ?? 1);
    },

    async updateMemberRole(orgId: string, actorUserId: string, targetUserId: string, nextRole: OrgRole): Promise<void> {
        const actorRole = await requireRole(orgId, actorUserId, ['owner', 'admin']);
        const target = await OrganisationRepository.findMembership(orgId, targetUserId);
        if (!target) throw new CustomError('Member not found', StatusCodes.NOT_FOUND);

        if (actorRole !== 'owner' && (target.role === 'owner' || nextRole === 'owner')) {
            throw new CustomError('Only an owner can assign or change owner roles', StatusCodes.FORBIDDEN);
        }
        if (target.role === 'owner' && nextRole !== 'owner') {
            const ownerCount = await OrganisationRepository.countOwners(orgId);
            if (ownerCount <= 1) {
                throw new CustomError('Cannot demote the last owner of the organisation', StatusCodes.BAD_REQUEST);
            }
        }

        await OrganisationRepository.updateMemberRole(orgId, targetUserId, nextRole);
        Logger.info('Organisation member role updated', { orgId, actorUserId, targetUserId, nextRole });
    },

    async removeMember(orgId: string, actorUserId: string, targetUserId: string): Promise<void> {
        const isSelf = actorUserId === targetUserId;
        const actorMembership = await OrganisationRepository.findMembership(orgId, actorUserId);
        if (!actorMembership) throw new CustomError('Organisation not found', StatusCodes.NOT_FOUND);

        const target = await OrganisationRepository.findMembership(orgId, targetUserId);
        if (!target) throw new CustomError('Member not found', StatusCodes.NOT_FOUND);

        if (!isSelf && actorMembership.role !== 'owner' && actorMembership.role !== 'admin') {
            throw new CustomError('You do not have permission to remove members', StatusCodes.FORBIDDEN);
        }
        if (!isSelf && actorMembership.role !== 'owner' && target.role === 'owner') {
            throw new CustomError('Only an owner can remove another owner', StatusCodes.FORBIDDEN);
        }
        if (target.role === 'owner') {
            const ownerCount = await OrganisationRepository.countOwners(orgId);
            if (ownerCount <= 1) {
                throw new CustomError('Cannot remove the last owner. Delete the organisation or promote another owner first.', StatusCodes.BAD_REQUEST);
            }
        }

        await OrganisationRepository.removeMembership(orgId, targetUserId);
        Logger.info('Organisation member removed', { orgId, actorUserId, targetUserId, isSelf });
    },

    async deleteOrganisation(orgId: string, actorUserId: string): Promise<void> {
        await requireRole(orgId, actorUserId, ['owner']);
        const org = await OrganisationRepository.findOrgById(orgId);
        if (!org) throw new CustomError('Organisation not found', StatusCodes.NOT_FOUND);
        if (org.logoPath) {
            await deleteDocument(org.logoPath);
        }
        await OrganisationRepository.deleteOrgAndRelations(orgId);
        Logger.info('Organisation deleted', { orgId, actorUserId });
    },
};
