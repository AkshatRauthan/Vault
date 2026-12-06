import { Schema, model } from 'mongoose';
import { uuidv7 } from 'uuidv7';

export type OrgAuditAction =
    | 'organisation.created'
    | 'organisation.updated'
    | 'organisation.logo_updated'
    | 'organisation.logo_removed'
    | 'invite.created'
    | 'invite.revoked'
    | 'member.joined'
    | 'member.role_updated'
    | 'member.removed'
    | 'document.signed'
    | 'document.deleted'
    | 'document.version_deleted'
    | 'key.created'
    | 'key.rotated'
    | 'key.revoked'
    | 'cosign.requested'
    | 'cosign.signed'
    | 'cosign.declined';

export interface IOrgAuditEvent {
    _id: string;
    orgId: string;
    actorUserId: string;
    action: OrgAuditAction;
    targetId?: string;
    detail?: string;
    createdAt: Date;
}

const orgAuditSchema = new Schema<IOrgAuditEvent>(
    {
        _id: { type: String, default: () => uuidv7() },
        orgId: { type: String, required: true, index: true },
        actorUserId: { type: String, required: true },
        action: { type: String, required: true },
        targetId: { type: String },
        detail: { type: String, maxlength: 300 },
    },
    { timestamps: { createdAt: true, updatedAt: false }, versionKey: false, id: false },
);

orgAuditSchema.index({ orgId: 1, createdAt: -1 });

export const OrgAuditModel = model<IOrgAuditEvent>('OrgAuditEvent', orgAuditSchema);
