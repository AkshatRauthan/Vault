import { Schema, model } from 'mongoose';
import { uuidv7 } from 'uuidv7';

export type VerificationOutcome = 'verified' | 'modified' | 'invalid';
export type VerificationMode = 'lookup' | 'embedded';

export interface IVerificationEvent {
    _id: string;
    eventId: string;
    documentId: string;
    versionId: string;
    mode: VerificationMode;
    outcome: VerificationOutcome;
    byteIdentical: boolean;
    signatureValid: boolean;
    checkedByUserId?: string;
    createdAt: Date;
}

const verificationEventSchema = new Schema<IVerificationEvent>(
    {
        _id: { type: String, default: () => uuidv7(), alias: 'eventId' },
        documentId: { type: String, required: true, index: true },
        versionId: { type: String, required: true, index: true },
        mode: { type: String, required: true, enum: ['lookup', 'embedded'] },
        outcome: { type: String, required: true, enum: ['verified', 'modified', 'invalid'] },
        byteIdentical: { type: Boolean, required: true },
        signatureValid: { type: Boolean, required: true },
        checkedByUserId: { type: String },
    },
    { timestamps: { createdAt: true, updatedAt: false }, versionKey: false, id: false },
);

verificationEventSchema.index({ versionId: 1, createdAt: -1 });

export const VerificationEventModel = model<IVerificationEvent>('VerificationEvent', verificationEventSchema);

export async function recordVerificationEvent(input: {
    documentId: string;
    versionId: string;
    mode: VerificationMode;
    byteIdentical: boolean;
    signatureValid: boolean;
    checkedByUserId?: string;
}): Promise<void> {
    const outcome: VerificationOutcome = !input.signatureValid
        ? 'invalid'
        : input.byteIdentical
          ? 'verified'
          : 'modified';
    try {
        await VerificationEventModel.create({
            documentId: input.documentId,
            versionId: input.versionId,
            mode: input.mode,
            outcome,
            byteIdentical: input.byteIdentical,
            signatureValid: input.signatureValid,
            ...(input.checkedByUserId ? { checkedByUserId: input.checkedByUserId } : {}),
        });
    } catch {
        // Verification audit logging must never break public verification.
    }
}

export async function listVerificationEvents(versionId: string, limit = 25): Promise<
    {
        eventId: string;
        documentId: string;
        versionId: string;
        mode: VerificationMode;
        outcome: VerificationOutcome;
        byteIdentical: boolean;
        signatureValid: boolean;
        checkedAt: Date;
    }[]
> {
    const rows = await VerificationEventModel.find({ versionId })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean<IVerificationEvent[]>()
        .exec();
    return rows.map((r) => ({
        eventId: r._id,
        documentId: r.documentId,
        versionId: r.versionId,
        mode: r.mode,
        outcome: r.outcome,
        byteIdentical: r.byteIdentical,
        signatureValid: r.signatureValid,
        checkedAt: r.createdAt,
    }));
}
