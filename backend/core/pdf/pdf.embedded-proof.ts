import type { ICoSignatureRecord, IProof } from '@core/sign';

export const VAULT_EMBEDDED_PROOF_SCHEMA = 'vault-embedded-proof/v1' as const;

const VAULT_META_START = '\n% ---VAULT-PROOF-V1-START---\n';
const VAULT_META_PREFIX = '%VAULT_PROOF_V1:';
const VAULT_META_END = '\n% ---VAULT-PROOF-V1-END---\n';

const START_MARKER = Buffer.from(VAULT_META_START, 'latin1');
const END_MARKER = Buffer.from(VAULT_META_END, 'latin1');

export interface IEmbeddedSegmentIndex {
    chunkCount: number;
    chunkSize: number;
    fileSize: number;
    leavesBase64: string;
}

export interface IEmbeddedVaultPayload {
    schema: typeof VAULT_EMBEDDED_PROOF_SCHEMA;
    documentId: string;
    versionId: string;
    manifest: IProof['manifest'];
    signature: string;
    certificate: IProof['certificate'];
    segmentIndex: IEmbeddedSegmentIndex;
    encryptedTextRecords?: string;
    coSignatures?: ICoSignatureRecord[];
}

export interface IExtractedVaultPdf {
    rawPdf: Buffer;
    payload: IEmbeddedVaultPayload | null;
    corrupted: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isValidPayload = (value: unknown): value is IEmbeddedVaultPayload => {
    if (!isRecord(value)) return false;
    if (value.schema !== VAULT_EMBEDDED_PROOF_SCHEMA) return false;
    if (typeof value.documentId !== 'string' || !value.documentId) return false;
    if (typeof value.versionId !== 'string' || !value.versionId) return false;
    if (!isRecord(value.manifest)) return false;
    if (typeof value.signature !== 'string' || !value.signature) return false;
    if (!isRecord(value.certificate)) return false;
    if (!isRecord(value.segmentIndex)) return false;
    const seg = value.segmentIndex;
    if (
        typeof seg.chunkCount !== 'number' ||
        typeof seg.chunkSize !== 'number' ||
        typeof seg.fileSize !== 'number' ||
        typeof seg.leavesBase64 !== 'string'
    ) {
        return false;
    }
    if (value.encryptedTextRecords !== undefined && typeof value.encryptedTextRecords !== 'string') {
        return false;
    }
    return true;
};

/**
 * Finds the byte offset from the trailing `startxref <offset> %%EOF` block so the appended
 * Vault metadata keeps `%%EOF` within the final 1024 bytes expected by PDF readers.
 */
const findLastStartXrefOffset = (pdf: Buffer): string | null => {
    const tailStart = Math.max(0, pdf.length - 2048);
    const tail = pdf.subarray(tailStart).toString('latin1');
    const matches = [...tail.matchAll(/startxref\s+(\d+)\s+%%EOF/g)];
    if (matches.length === 0) return null;
    return matches[matches.length - 1][1] ?? null;
};

/**
 * Segregates an uploaded PDF into its original raw bytes and any embedded Vault proof payload.
 * Must be called before preflight or fingerprinting so the embedded Vault block never affects
 * raw byte hashes or PDF preflight checks.
 */
export const extractVaultProofFromPdf = (pdf: Buffer): IExtractedVaultPdf => {
    const startIdx = pdf.lastIndexOf(START_MARKER);
    if (startIdx === -1) {
        return { rawPdf: pdf, payload: null, corrupted: false };
    }

    const rawPdf = pdf.subarray(0, startIdx);
    const bodyStart = startIdx + START_MARKER.length;
    const endIdx = pdf.indexOf(END_MARKER, bodyStart);
    if (endIdx === -1) {
        return { rawPdf, payload: null, corrupted: true };
    }

    const body = pdf.subarray(bodyStart, endIdx).toString('utf8').trim();
    if (!body.startsWith(VAULT_META_PREFIX)) {
        return { rawPdf, payload: null, corrupted: true };
    }

    const base64 = body.slice(VAULT_META_PREFIX.length).trim();
    try {
        const json = Buffer.from(base64, 'base64').toString('utf8');
        const parsed: unknown = JSON.parse(json);
        if (!isValidPayload(parsed)) {
            return { rawPdf, payload: null, corrupted: true };
        }
        return { rawPdf, payload: parsed, corrupted: false };
    } catch {
        return { rawPdf, payload: null, corrupted: true };
    }
};

/**
 * Appends a Vault proof & encrypted text index block using a PDF comment separator followed by
 * a valid `startxref ... %%EOF` tail so standard PDF viewers open the file without errors while
 * preserving the exact original PDF bytes before the separator.
 */
export const embedVaultProofInPdf = (pdf: Buffer, payload: IEmbeddedVaultPayload): Buffer => {
    const { rawPdf } = extractVaultProofFromPdf(pdf);
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
    const xrefOffset = findLastStartXrefOffset(rawPdf);
    const eofTail = xrefOffset ? `startxref\n${xrefOffset}\n%%EOF\n` : '';
    const block = Buffer.from(`${VAULT_META_START}${VAULT_META_PREFIX}${encoded}${VAULT_META_END}${eofTail}`, 'latin1');
    return Buffer.concat([rawPdf, block]);
};
