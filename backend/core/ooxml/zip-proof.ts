import { gunzipSync, gzipSync } from 'node:zlib';
import type { IEmbeddedVaultPayload } from '../pdf/pdf.embedded-proof';
import { VAULT_EMBEDDED_PROOF_SCHEMA } from '../pdf/pdf.embedded-proof';

const EOCD_SIG = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
const ZIP_PROOF_PREFIX = 'VAULT_OOXML_PROOF_V1:';
const LEGACY_DOCX_PREFIX = 'VAULT_DOCX_PROOF_V1:';
const MAX_ZIP_COMMENT = 65535;

export interface IExtractedVaultZip {
    rawZip: Buffer;
    payload: IEmbeddedVaultPayload | null;
    corrupted: boolean;
}

const findEocdOffset = (buf: Buffer): number => {
    const minOffset = Math.max(0, buf.length - (MAX_ZIP_COMMENT + 22));
    for (let i = buf.length - 22; i >= minOffset; i--) {
        if (
            buf[i] === EOCD_SIG[0] &&
            buf[i + 1] === EOCD_SIG[1] &&
            buf[i + 2] === EOCD_SIG[2] &&
            buf[i + 3] === EOCD_SIG[3]
        ) {
            const commentLen = buf.readUInt16LE(i + 20);
            if (i + 22 + commentLen === buf.length) {
                return i;
            }
        }
    }
    return -1;
};

/**
 * Embeds the Vault proof inside an OOXML (.docx / .xlsx / .pptx) ZIP
 * End-of-Central-Directory (EOCD) comment. Because ZIP entry streams and
 * central directory offsets remain untouched, extracting the proof restores
 * the exact original OOXML bytes 100% losslessly.
 */
export function embedVaultProofInZip(
    rawZip: Buffer,
    payload: IEmbeddedVaultPayload,
    prefix: string = ZIP_PROOF_PREFIX,
): Buffer {
    const eocdOffset = findEocdOffset(rawZip);
    if (eocdOffset === -1) {
        return rawZip;
    }

    const compressed = gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'));
    const commentBuf = Buffer.from(`${prefix}${compressed.toString('base64')}`, 'utf8');
    if (commentBuf.length > MAX_ZIP_COMMENT) {
        return rawZip;
    }

    const header = Buffer.from(rawZip.subarray(0, eocdOffset + 22));
    header.writeUInt16LE(commentBuf.length, eocdOffset + 20);
    return Buffer.concat([header, commentBuf]);
}

export function extractVaultProofFromZip(candidate: Buffer): IExtractedVaultZip {
    const eocdOffset = findEocdOffset(candidate);
    if (eocdOffset === -1) {
        return { rawZip: candidate, payload: null, corrupted: false };
    }

    const commentLen = candidate.readUInt16LE(eocdOffset + 20);
    if (commentLen === 0) {
        return { rawZip: candidate, payload: null, corrupted: false };
    }

    const commentStr = candidate.subarray(eocdOffset + 22, eocdOffset + 22 + commentLen).toString('utf8');
    const matchedPrefix = commentStr.startsWith(ZIP_PROOF_PREFIX)
        ? ZIP_PROOF_PREFIX
        : commentStr.startsWith(LEGACY_DOCX_PREFIX)
          ? LEGACY_DOCX_PREFIX
          : null;

    if (!matchedPrefix) {
        return { rawZip: candidate, payload: null, corrupted: false };
    }

    const rawZip = Buffer.from(candidate.subarray(0, eocdOffset + 22));
    rawZip.writeUInt16LE(0, eocdOffset + 20);

    try {
        const b64 = commentStr.slice(matchedPrefix.length);
        const jsonBuf = gunzipSync(Buffer.from(b64, 'base64'));
        const parsed = JSON.parse(jsonBuf.toString('utf8')) as IEmbeddedVaultPayload;
        if (!parsed || parsed.schema !== VAULT_EMBEDDED_PROOF_SCHEMA || !parsed.documentId || !parsed.versionId) {
            return { rawZip, payload: null, corrupted: true };
        }
        return { rawZip, payload: parsed, corrupted: false };
    } catch {
        return { rawZip, payload: null, corrupted: true };
    }
}
