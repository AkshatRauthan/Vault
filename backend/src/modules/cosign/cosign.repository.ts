import type { IKeyCertificate } from '@core/sign';
import { SignatureRequestModel, type ISignatureRequestDoc } from './cosign.model';

export const CosignRepository = {
    createRequest: (input: {
        documentId: string;
        versionId: string;
        orgId: string;
        requestedByUserId: string;
        signerUserId: string;
        note?: string;
        expiresAt?: Date;
    }): Promise<ISignatureRequestDoc> =>
        SignatureRequestModel.create(input).then((doc) => doc.toObject() as unknown as ISignatureRequestDoc),

    findById: (requestId: string): Promise<ISignatureRequestDoc | null> =>
        SignatureRequestModel.findById(requestId).lean<ISignatureRequestDoc>().exec(),

    findByVersionAndSigner: (versionId: string, signerUserId: string): Promise<ISignatureRequestDoc | null> =>
        SignatureRequestModel.findOne({ versionId, signerUserId }).lean<ISignatureRequestDoc>().exec(),

    listInbox: (signerUserId: string): Promise<ISignatureRequestDoc[]> =>
        SignatureRequestModel.find({ signerUserId, status: { $ne: 'revoked' } })
            .sort({ createdAt: -1 })
            .lean<ISignatureRequestDoc[]>()
            .exec(),

    listByVersion: (versionId: string): Promise<ISignatureRequestDoc[]> =>
        SignatureRequestModel.find({ versionId }).sort({ createdAt: 1 }).lean<ISignatureRequestDoc[]>().exec(),

    listSignedByVersion: (versionId: string): Promise<ISignatureRequestDoc[]> =>
        SignatureRequestModel.find({ versionId, status: 'signed' })
            .sort({ signedAt: 1 })
            .lean<ISignatureRequestDoc[]>()
            .exec(),

    markSigned: (
        requestId: string,
        signerUserId: string,
        data: { keyId: string; keyVersion: number; signature: string; certificate: IKeyCertificate; signedAt: Date },
    ): Promise<ISignatureRequestDoc | null> =>
        SignatureRequestModel.findOneAndUpdate(
            { _id: requestId, signerUserId, status: 'pending' },
            { $set: { status: 'signed', ...data } },
            { new: true },
        )
            .lean<ISignatureRequestDoc>()
            .exec(),

    markDeclined: (requestId: string, signerUserId: string): Promise<ISignatureRequestDoc | null> =>
        SignatureRequestModel.findOneAndUpdate(
            { _id: requestId, signerUserId, status: 'pending' },
            { $set: { status: 'declined', declinedAt: new Date() } },
            { new: true },
        )
            .lean<ISignatureRequestDoc>()
            .exec(),

    deletePending: async (requestId: string): Promise<boolean> => {
        const res = await SignatureRequestModel.deleteOne({ _id: requestId, status: 'pending' }).exec();
        return res.deletedCount > 0;
    },

    touchReminded: (requestId: string): Promise<ISignatureRequestDoc | null> =>
        SignatureRequestModel.findByIdAndUpdate(
            requestId,
            { $set: { lastRemindedAt: new Date() } },
            { new: true },
        )
            .lean<ISignatureRequestDoc>()
            .exec(),
};
