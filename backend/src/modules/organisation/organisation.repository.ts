import { OrganisationModel, type IOrganisation } from './organisation.model';
import { OrgMembershipModel, type IOrgMembership, type OrgRole } from './org-membership.model';
import { OrgInviteModel, type IOrgInvite } from './org-invite.model';
import { OrgAuditModel, type IOrgAuditEvent, type OrgAuditAction } from './org-audit.model';

export const OrganisationRepository = {
    createOrg: (input: { name: string; slug: string; description?: string; createdBy: string }): Promise<IOrganisation> =>
        OrganisationModel.create(input).then((doc) => doc.toObject() as unknown as IOrganisation),

    findOrgById: (orgId: string): Promise<IOrganisation | null> =>
        OrganisationModel.findById(orgId).exec().then((doc) => (doc ? (doc.toObject() as unknown as IOrganisation) : null)),

    updateOrg: (orgId: string, patch: { name?: string; description?: string }): Promise<IOrganisation | null> =>
        OrganisationModel.findByIdAndUpdate(orgId, { $set: patch }, { new: true, runValidators: true })
            .exec()
            .then((doc) => (doc ? (doc.toObject() as unknown as IOrganisation) : null)),

    updateLogo: (orgId: string, logoPath: string): Promise<IOrganisation | null> =>
        OrganisationModel.findByIdAndUpdate(
            orgId,
            { $set: { logoPath, logoUpdatedAt: new Date() } },
            { new: true },
        )
            .exec()
            .then((doc) => (doc ? (doc.toObject() as unknown as IOrganisation) : null)),

    clearLogo: (orgId: string): Promise<IOrganisation | null> =>
        OrganisationModel.findByIdAndUpdate(
            orgId,
            { $unset: { logoPath: 1, logoUpdatedAt: 1 } },
            { new: true },
        )
            .exec()
            .then((doc) => (doc ? (doc.toObject() as unknown as IOrganisation) : null)),

    deleteOrgAndRelations: async (orgId: string): Promise<void> => {
        await Promise.all([
            OrgInviteModel.deleteMany({ orgId }).exec(),
            OrgMembershipModel.deleteMany({ orgId }).exec(),
            OrganisationModel.deleteOne({ _id: orgId }).exec(),
        ]);
    },

    addMembership: (orgId: string, userId: string, role: OrgRole): Promise<IOrgMembership> =>
        OrgMembershipModel.create({ orgId, userId, role }).then((doc) => doc.toObject() as unknown as IOrgMembership),

    findMembership: (orgId: string, userId: string): Promise<IOrgMembership | null> =>
        OrgMembershipModel.findOne({ orgId, userId }).lean<IOrgMembership>().exec(),

    listMembershipsForUser: (userId: string): Promise<IOrgMembership[]> =>
        OrgMembershipModel.find({ userId }).sort({ createdAt: -1 }).lean<IOrgMembership[]>().exec(),

    listMembershipsForOrg: (orgId: string): Promise<IOrgMembership[]> =>
        OrgMembershipModel.find({ orgId }).sort({ createdAt: 1 }).lean<IOrgMembership[]>().exec(),

    countOwners: (orgId: string): Promise<number> =>
        OrgMembershipModel.countDocuments({ orgId, role: 'owner' }).exec(),

    listOwners: (orgId: string): Promise<IOrgMembership[]> =>
        OrgMembershipModel.find({ orgId, role: 'owner' }).lean<IOrgMembership[]>().exec(),

    countMembersForOrgs: async (orgIds: string[]): Promise<Map<string, number>> => {
        if (orgIds.length === 0) return new Map();
        const rows = await OrgMembershipModel.aggregate<{ _id: string; count: number }>([
            { $match: { orgId: { $in: orgIds } } },
            { $group: { _id: '$orgId', count: { $sum: 1 } } },
        ]).exec();
        return new Map(rows.map((r) => [r._id, r.count]));
    },

    findOrgsByIds: async (orgIds: string[]): Promise<IOrganisation[]> => {
        if (orgIds.length === 0) return [];
        const docs = await OrganisationModel.find({ _id: { $in: orgIds } }).exec();
        return docs.map((d) => d.toObject() as unknown as IOrganisation);
    },

    updateMemberRole: (orgId: string, userId: string, role: OrgRole): Promise<IOrgMembership | null> =>
        OrgMembershipModel.findOneAndUpdate({ orgId, userId }, { $set: { role } }, { new: true })
            .lean<IOrgMembership>()
            .exec(),

    removeMembership: async (orgId: string, userId: string): Promise<boolean> => {
        const res = await OrgMembershipModel.deleteOne({ orgId, userId }).exec();
        return res.deletedCount > 0;
    },

    createInvite: (input: {
        orgId: string;
        code: string;
        role: Exclude<OrgRole, 'owner'>;
        createdBy: string;
        targetUserId?: string;
        expiresAt: Date;
        maxUses?: number;
    }): Promise<IOrgInvite> =>
        OrgInviteModel.create(input).then((doc) => doc.toObject() as unknown as IOrgInvite),

    listInvites: (orgId: string): Promise<IOrgInvite[]> =>
        OrgInviteModel.find({ orgId }).sort({ createdAt: -1 }).lean<IOrgInvite[]>().exec(),

    listIncomingInvites: (targetUserId: string): Promise<IOrgInvite[]> =>
        OrgInviteModel.find({ targetUserId, status: 'pending', expiresAt: { $gt: new Date() } })
            .sort({ createdAt: -1 })
            .lean<IOrgInvite[]>()
            .exec(),

    findInviteById: (inviteId: string): Promise<IOrgInvite | null> =>
        OrgInviteModel.findById(inviteId).lean<IOrgInvite>().exec(),

    findPendingDirectInvite: (orgId: string, targetUserId: string): Promise<IOrgInvite | null> =>
        OrgInviteModel.findOne({ orgId, targetUserId, status: 'pending', expiresAt: { $gt: new Date() } })
            .lean<IOrgInvite>()
            .exec(),

    markInviteStatus: (inviteId: string, status: 'accepted' | 'declined'): Promise<IOrgInvite | null> =>
        OrgInviteModel.findOneAndUpdate({ _id: inviteId, status: 'pending' }, { $set: { status } }, { new: true })
            .lean<IOrgInvite>()
            .exec(),

    findInviteByCode: (code: string): Promise<IOrgInvite | null> =>
        OrgInviteModel.findOne({ code }).lean<IOrgInvite>().exec(),

    incrementInviteUses: async (inviteId: string): Promise<void> => {
        await OrgInviteModel.updateOne({ _id: inviteId }, { $inc: { usesCount: 1 } }).exec();
    },

    deleteInvite: async (orgId: string, inviteId: string): Promise<boolean> => {
        const res = await OrgInviteModel.deleteOne({ _id: inviteId, orgId }).exec();
        return res.deletedCount > 0;
    },

    addAuditEvent: (input: {
        orgId: string;
        actorUserId: string;
        action: OrgAuditAction;
        targetId?: string;
        detail?: string;
    }): Promise<IOrgAuditEvent> =>
        OrgAuditModel.create(input).then((doc) => doc.toObject() as unknown as IOrgAuditEvent),

    listAuditEvents: (orgId: string, limit = 50): Promise<IOrgAuditEvent[]> =>
        OrgAuditModel.find({ orgId }).sort({ createdAt: -1 }).limit(limit).lean<IOrgAuditEvent[]>().exec(),
};
