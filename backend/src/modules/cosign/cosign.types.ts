import type { ICoSignatureRecord, IKeyCertificate } from '@core/sign';
import type { SignatureRequestStatus } from './cosign.model';

export type { SignatureRequestStatus };

export interface ISignatureRequestView {
    requestId: string;
    documentId: string;
    versionId: string;
    orgId: string;
    documentName?: string;
    versionNumber?: number;
    requestedByUserId: string;
    requestedByName: string;
    requestedByTag: string;
    signerUserId: string;
    signerName: string;
    signerTag: string;
    signerAvatarUrl?: string;
    status: SignatureRequestStatus;
    note?: string;
    keyId?: string;
    keyVersion?: number;
    signedAt?: Date;
    declinedAt?: Date;
    expiresAt?: Date;
    lastRemindedAt?: Date;
    createdAt: Date;
}

export interface IPublicCoSignature extends ICoSignatureRecord {
    signerName: string;
    signerTag: string;
    signerAvatarUrl?: string;
    certificate: IKeyCertificate;
}
