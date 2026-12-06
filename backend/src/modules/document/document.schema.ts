import { z } from 'zod';

const normalizeLabelsInput = (raw: unknown): unknown => {
    if (raw === undefined || raw === null || raw === '') return [];
    let items: unknown[] = [];
    if (Array.isArray(raw)) {
        items = raw;
    } else if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (!trimmed) return [];
        if (trimmed.startsWith('[')) {
            try {
                const parsed = JSON.parse(trimmed);
                items = Array.isArray(parsed) ? parsed : [trimmed];
            } catch {
                items = trimmed.split(',');
            }
        } else {
            items = trimmed.split(',');
        }
    } else {
        return raw;
    }

    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of items) {
        if (typeof item !== 'string') continue;
        const clean = item.trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            result.push(clean);
        }
    }
    return result;
};

export const labelsSchema = z.preprocess(
    normalizeLabelsInput,
    z
        .array(z.string().trim().min(1, 'Label cannot be empty').max(32, 'Label must be 32 characters or fewer'))
        .max(10, 'At most 10 labels per version'),
);

export const uploadBodySchema = z.object({
    /** Omit to create a new document; provide to upload a new version of an existing one. */
    documentId: z.string().uuid('Invalid document id').optional(),
    /** Optional organisation id when creating a document inside an organisation workspace. */
    orgId: z.string().uuid('Invalid organisation id').optional(),
    /** Required only when creating a new document. */
    displayName: z.string().trim().min(1, 'Name is required').max(200, 'Name is too long').optional(),
    labels: labelsSchema.optional(),
    /** Optional signing key ID; defaults to the user's most recent active key. */
    keyId: z.string().uuid('Invalid signing key id').optional(),
});

export const listDocumentsQuerySchema = z.object({
    orgId: z.string().uuid('Invalid organisation id').optional(),
});

export const updateLabelsBodySchema = z.object({
    labels: labelsSchema,
});

export const documentParamsSchema = z.object({
    documentId: z.string().uuid('Invalid document id'),
});

export const versionParamsSchema = documentParamsSchema.extend({
    versionId: z.string().uuid('Invalid version id'),
});

export type UploadBody = z.infer<typeof uploadBodySchema>;
export type ListDocumentsQuery = z.infer<typeof listDocumentsQuerySchema>;
export type UpdateLabelsBody = z.infer<typeof updateLabelsBodySchema>;
export type DocumentParams = z.infer<typeof documentParamsSchema>;
export type VersionParams = z.infer<typeof versionParamsSchema>;