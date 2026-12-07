import JSZip from 'jszip';
import type { IPreflightLimits } from '../pdf/pdf.types';

export const ZIP_LOCAL_HEADER = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
export const MAX_OOXML_ZIP_ENTRIES = 2000;
export const MAX_OOXML_XML_BYTES = 35 * 1024 * 1024;

export type OoxmlPreflightFailureReason =
    | 'unsupported-media-type'
    | 'encrypted'
    | 'javascript-or-launch-action'
    | 'malformed-or-unrecoverable'
    | 'limits-exceeded';

export interface IOoxmlZipLoadResult {
    ok: boolean;
    zip?: JSZip;
    reason?: OoxmlPreflightFailureReason;
    detail?: string;
}

export async function loadAndValidateOoxmlZip(
    file: Buffer,
    limits: IPreflightLimits,
    label: string,
): Promise<IOoxmlZipLoadResult> {
    if (file.length > limits.maxFileSizeBytes) {
        return {
            ok: false,
            reason: 'limits-exceeded',
            detail: `${label} exceeds maximum upload size (${limits.maxFileSizeBytes} bytes)`,
        };
    }

    let zip: JSZip;
    try {
        zip = await JSZip.loadAsync(file);
    } catch {
        return {
            ok: false,
            reason: 'malformed-or-unrecoverable',
            detail: `File is not a valid ${label}/ZIP archive`,
        };
    }

    const entryNames = Object.keys(zip.files);
    if (entryNames.length > MAX_OOXML_ZIP_ENTRIES) {
        return {
            ok: false,
            reason: 'limits-exceeded',
            detail: `${label} archive contains too many entries (${entryNames.length})`,
        };
    }

    if (entryNames.some((n) => n === 'EncryptionInfo' || n === 'EncryptedPackage')) {
        return {
            ok: false,
            reason: 'encrypted',
            detail: `Password-encrypted ${label} files are not supported`,
        };
    }

    if (entryNames.some((n) => n.toLowerCase().endsWith('vbaproject.bin'))) {
        return {
            ok: false,
            reason: 'javascript-or-launch-action',
            detail: `Macro-enabled ${label} files (vbaProject.bin) are rejected for security`,
        };
    }

    return { ok: true, zip };
}
