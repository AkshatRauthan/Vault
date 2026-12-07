import type { OrgRole } from './org-membership.model';
import type { OrgAuditAction } from './org-audit.model';

export type { OrgRole, OrgAuditAction };

export interface IPublicOrganisation {
    orgId: string;
    name: string;
    slug: string;
    description?: string;
    logoUrl?: string;
    role: OrgRole;
    memberCount: number;
    createdAt: Date;
    updatedAt: Date;
}

export interface IOrgMemberView {
    userId: string;
    name: string;
    tag: string;
    avatarUrl?: string;
    role: OrgRole;
    joinedAt: Date;
}

export interface IOrgInviteView {
    inviteId: string;
    orgId: string;
    code: string;
    role: Exclude<OrgRole, 'owner'>;
    targetUserId?: string;
    status: 'pending' | 'accepted' | 'declined';
    expiresAt: Date;
    maxUses?: number;
    usesCount: number;
    createdAt: Date;
}

export interface IIncomingOrgInvitationView {
    inviteId: string;
    orgId: string;
    orgName: string;
    orgSlug: string;
    orgLogoUrl?: string;
    role: Exclude<OrgRole, 'owner'>;
    invitedByName: string;
    invitedByTag: string;
    expiresAt: Date;
    createdAt: Date;
}

export interface IOrgAuditEventView {
    eventId: string;
    orgId: string;
    actorUserId: string;
    actorName: string;
    actorTag: string;
    actorAvatarUrl?: string;
    action: OrgAuditAction;
    targetId?: string;
    detail?: string;
    createdAt: Date;
}
