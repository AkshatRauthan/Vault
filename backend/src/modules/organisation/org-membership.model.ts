import { Schema, model } from 'mongoose';
import { uuidv7 } from 'uuidv7';

export type OrgRole = 'owner' | 'admin' | 'member' | 'viewer';

export interface IOrgMembership {
    _id: string;
    membershipId: string;
    orgId: string;
    userId: string;
    role: OrgRole;
    createdAt: Date;
    updatedAt: Date;
}

const orgMembershipSchema = new Schema<IOrgMembership>(
    {
        _id: { type: String, default: () => uuidv7(), alias: 'membershipId' },
        orgId: { type: String, required: true, index: true },
        userId: { type: String, required: true, index: true },
        role: { type: String, required: true, enum: ['owner', 'admin', 'member', 'viewer'], default: 'member' },
    },
    {
        timestamps: true,
        versionKey: false,
        id: false,
    },
);

orgMembershipSchema.index({ orgId: 1, userId: 1 }, { unique: true });

export const OrgMembershipModel = model<IOrgMembership>('OrgMembership', orgMembershipSchema);
