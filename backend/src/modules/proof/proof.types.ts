import { IKeyCertificate, ISignedManifest } from '@core/sign';

/** Shape returned by the repository. proofId is the uuidv7 primary key. */
export interface IProofRecord {
    proofId: string;
    documentId: string;
    versionId: string;
    manifestCanonical: string;
    /** The strict manifest, or a content-profile manifest that extends it. */
    manifest: ISignedManifest;
    signature: string;
    certificate: IKeyCertificate;
    signedAt: Date;
    signedByUserId: string;
    /** Page leaf hashes for legacy vault-pdf-text-v1 proofs. */
    textLeafHashes?: string[];
    createdAt: Date;
}

export interface INewProofInput {
    documentId: string;
    versionId: string;
    manifestCanonical: string;
    manifest: ISignedManifest;
    signature: string;
    certificate: IKeyCertificate;
    signedByUserId: string;
    textLeafHashes?: string[];
    /**
     * OpenBao-encrypted, gzip-compressed paragraph text and PDF line geometry for client-side diffs.
     * Deliberately excluded from IProofRecord and normal Mongo reads; fetch via findEncryptedTextRecords.
     */
    encryptedTextRecords?: string;
}

export interface ISegmentIndexRecord {
    segmentIndexId: string;
    proofId: string;
    versionId: string;
    chunkCount: number;
    chunkSize: number;
    fileSize: number;
    leaves: Buffer;
    createdAt: Date;
}

export interface INewSegmentIndexInput {
    proofId: string;
    versionId: string;
    chunkCount: number;
    chunkSize: number;
    fileSize: number;
    leaves: Buffer;
}