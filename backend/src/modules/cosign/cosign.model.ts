import { Schema, model } from 'mongoose';
import { uuidv7 } from 'uuidv7';
import type { IKeyCertificate } from '@core/sign';

export type SignatureRequestStatus = 'pending' | 'signed' | 'declined' | 'revoked';

export interface ISignatureRequestDoc {
    _id: string;
    requestId: string;
    documentId: string;
    versionId: string;
    orgId: string;
    requestedByUserId: string;
    signerUserId: string;
    status: SignatureRequestStatus;
    note?: string;
    keyId?: string;
    keyVersion?: number;
    signature?: string;
    certificate?: IKeyCertificate;
    signedAt?: Date;
    declinedAt?: Date;
    expiresAt?: Date;
    lastRemindedAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}

const signatureRequestSchema = new Schema<ISignatureRequestDoc>(
    {
        _id: { type: String, default: () => uuidv7(), alias: 'requestId' },
        documentId: { type: String, required: true, immutable: true },
        versionId: { type: String, required: true, immutable: true, index: true },
        orgId: { type: String, required: true, immutable: true, index: true },
        requestedByUserId: { type: String, required: true, immutable: true },
        signerUserId: { type: String, required: true, immutable: true, index: true },
        status: {
            type: String,
            required: true,
            enum: ['pending', 'signed', 'declined', 'revoked'],
            default: 'pending',
        },
        note: { type: String, trim: true, maxlength: 240 },
        keyId: { type: String },
        keyVersion: { type: Number },
        signature: { type: String },
        certificate: { type: Schema.Types.Mixed },
        signedAt: { type: Date },
        declinedAt: { type: Date },
        expiresAt: { type: Date },
        lastRemindedAt: { type: Date },
    },
    { timestamps: true, versionKey: false, id: false },
);

signatureRequestSchema.index({ versionId: 1, signerUserId: 1 }, { unique: true });

export const SignatureRequestModel = model<ISignatureRequestDoc>('SignatureRequest', signatureRequestSchema);
