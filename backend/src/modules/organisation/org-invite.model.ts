import { Schema, model } from 'mongoose';
import { uuidv7 } from 'uuidv7';
import type { OrgRole } from './org-membership.model';

export interface IOrgInvite {
    _id: string;
    inviteId: string;
    orgId: string;
    code: string;
    role: Exclude<OrgRole, 'owner'>;
    createdBy: string;
    targetUserId?: string;
    status: 'pending' | 'accepted' | 'declined';
    expiresAt: Date;
    maxUses?: number;
    usesCount: number;
    createdAt: Date;
    updatedAt: Date;
}

const orgInviteSchema = new Schema<IOrgInvite>(
    {
        _id: { type: String, default: () => uuidv7(), alias: 'inviteId' },
        orgId: { type: String, required: true, index: true },
        code: { type: String, required: true, unique: true, trim: true },
        role: { type: String, required: true, enum: ['admin', 'member', 'viewer'], default: 'member' },
        createdBy: { type: String, required: true },
        targetUserId: { type: String, index: true },
        status: { type: String, required: true, enum: ['pending', 'accepted', 'declined'], default: 'pending' },
        expiresAt: { type: Date, required: true },
        maxUses: { type: Number, min: 1 },
        usesCount: { type: Number, required: true, default: 0 },
    },
    {
        timestamps: true,
        versionKey: false,
        id: false,
    },
);

export const OrgInviteModel = model<IOrgInvite>('OrgInvite', orgInviteSchema);
