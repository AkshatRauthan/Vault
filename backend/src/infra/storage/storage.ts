import { timingSafeEqual } from 'node:crypto';
import { StatusCodes } from 'http-status-codes';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

import { CustomError, Logger } from '@shared';
import { StorageConfig } from '@vault/config';

import { sha256Hex } from '@vault/shared';
import type { IDocumentLocation, IUploadResult } from './storage.types';

const SEGMENT_RE = /^[A-Za-z0-9_-]+$/;

let client: SupabaseClient | null = null;

const getClient = (): SupabaseClient => {
	client ??= createClient(StorageConfig.SUPABASE_URL, StorageConfig.SUPABASE_SERVICE_ROLE_KEY, {
		auth: { persistSession: false, autoRefreshToken: false },
	});
	return client;
};

const bucket = () => getClient().storage.from(StorageConfig.SUPABASE_BUCKET);

const isAlreadyExists = (error: { message: string; statusCode?: string | number }): boolean =>
	String(error.statusCode) === '409' || /already exists|duplicate/i.test(error.message);

export const buildDocumentPath = (loc: IDocumentLocation): string => {
	const segments = [loc.orgId ?? loc.userId, loc.documentId, loc.versionId];
	for (const seg of segments) {
		if (!SEGMENT_RE.test(seg)) {
			throw new CustomError('Invalid storage path segment', StatusCodes.BAD_REQUEST);
		}
	}
	return loc.orgId
		? `documents/org/${loc.orgId}/${loc.documentId}/${loc.versionId}.pdf`
		: `documents/${loc.userId}/${loc.documentId}/${loc.versionId}.pdf`;
};

export const uploadDocument = async (
	loc: IDocumentLocation,
	data: Buffer,
): Promise<IUploadResult> => {
	const path = buildDocumentPath(loc);
	const { error } = await bucket().upload(path, data, {
		contentType: 'application/pdf',
		upsert: false, // paths are immutable; never overwrite a version
	});
	if (error) {
		if (isAlreadyExists(error)) {
			Logger.warn('Storage object already exists', { path });
			throw new CustomError('Document version already stored', StatusCodes.CONFLICT);
		}
		Logger.error('Storage upload failed', { path, error: error.message });
		throw new CustomError('Failed to store document', StatusCodes.BAD_GATEWAY);
	}
	return { path, sha256: sha256Hex(data), size: data.length };
};

/** Stored file is for download only, never for verification. Hash is re-checked on every read. */
export const downloadDocument = async (
	path: string,
	expectedSha256: string,
): Promise<Buffer> => {
	const { data, error } = await bucket().download(path);
	if (error || !data) {
		Logger.error('Storage download failed', { path, error: error?.message });
		throw new CustomError('Failed to retrieve document', StatusCodes.BAD_GATEWAY);
	}
	const buf = Buffer.from(await data.arrayBuffer());
	const actual = Buffer.from(sha256Hex(buf), 'hex');
	const expected = Buffer.from(expectedSha256, 'hex');
	if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
		Logger.error('Stored document hash mismatch', { path });
		throw new CustomError('Stored document failed integrity check', StatusCodes.CONFLICT);
	}
	return buf;
};

export const deleteDocument = async (path: string): Promise<void> => {
	const { error } = await bucket().remove([path]);
	if (error) {
		Logger.error('Storage delete failed', { path, error: error.message });
		throw new CustomError('Failed to delete document', StatusCodes.BAD_GATEWAY);
	}
};

export const deleteDocuments = async (paths: string[]): Promise<void> => {
	if (paths.length === 0) return;
	const { error } = await bucket().remove(paths);
	if (error) {
		Logger.error('Storage batch delete failed', { count: paths.length, error: error.message });
		throw new CustomError('Failed to delete documents from storage', StatusCodes.BAD_GATEWAY);
	}
};

export type ImageMimeType = 'image/png' | 'image/jpeg' | 'image/webp';

/** Sniffs magic bytes so spoofed Content-Type headers cannot store non-image payloads. */
export const detectImageContentType = (buf: Buffer): ImageMimeType | null => {
	if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
		return 'image/png';
	}
	if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
		return 'image/jpeg';
	}
	if (
		buf.length >= 12 &&
		buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
		buf.subarray(8, 12).toString('ascii') === 'WEBP'
	) {
		return 'image/webp';
	}
	return null;
};

export const uploadAsset = async (path: string, data: Buffer, contentType: string): Promise<void> => {
	const { error } = await bucket().upload(path, data, { contentType, upsert: true });
	if (error) {
		Logger.error('Asset upload failed', { path, error: error.message });
		throw new CustomError('Failed to store image', StatusCodes.BAD_GATEWAY);
	}
};

export const downloadAsset = async (path: string): Promise<{ buffer: Buffer; contentType: string }> => {
	const { data, error } = await bucket().download(path);
	if (error || !data) {
		Logger.error('Asset download failed', { path, error: error?.message });
		throw new CustomError('Image not found', StatusCodes.NOT_FOUND);
	}
	const buffer = Buffer.from(await data.arrayBuffer());
	const contentType = detectImageContentType(buffer) ?? data.type ?? 'application/octet-stream';
	return { buffer, contentType };
};

/**
 * Lightweight connectivity check for /api/health: fetches the bucket's own metadata rather than
 * listing objects, so it costs nothing proportional to how many documents are stored.
 */
export const pingStorage = async (): Promise<void> => {
	const { error } = await getClient().storage.getBucket(StorageConfig.SUPABASE_BUCKET);
	if (error) throw new CustomError(`Storage is unreachable: ${error.message}`, StatusCodes.SERVICE_UNAVAILABLE, false);
};

/** Only hand this out after the object's hash has been verified; the URL bypasses the re-check. */
export const getSignedDownloadUrl = async (
	path: string,
	ttlSeconds: number = StorageConfig.SIGNED_URL_TTL_SECONDS,
): Promise<string> => {
	const { data, error } = await bucket().createSignedUrl(path, ttlSeconds, { download: true });
	if (error || !data) {
		Logger.error('Signed URL creation failed', { path, error: error?.message });
		throw new CustomError('Failed to create download link', StatusCodes.BAD_GATEWAY);
	}
	return data.signedUrl;
};