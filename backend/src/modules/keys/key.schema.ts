import { z } from 'zod';

const normalizeTagsInput = (raw: unknown): unknown => {
    if (raw === undefined || raw === null || raw === '') return [];
    const items = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : null;
    if (!items) return raw;

    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of items) {
        if (typeof item !== 'string') continue;
        const clean = item.trim();
        if (!clean) continue;
        const lower = clean.toLowerCase();
        if (!seen.has(lower)) {
            seen.add(lower);
            result.push(clean);
        }
    }
    return result;
};

export const keyTagsSchema = z.preprocess(
    normalizeTagsInput,
    z
        .array(z.string().trim().min(1, 'Tag cannot be empty').max(32, 'Tag must be 32 characters or fewer'))
        .max(10, 'At most 10 tags per key'),
);

export const createKeyBodySchema = z.object({
    name: z.string().trim().min(1, 'Key name cannot be empty').max(80, 'Key name must be 80 characters or fewer').optional(),
    tags: keyTagsSchema.optional(),
    orgId: z.string().uuid('Invalid organisation id').optional(),
});

export const updateKeyBodySchema = z.object({
    name: z.string().trim().max(80, 'Key name must be 80 characters or fewer').optional(),
    tags: keyTagsSchema.optional(),
    orgId: z.string().uuid('Invalid organisation id').optional(),
});

export const keyIdParamsSchema = z.object({
    keyId: z.string().uuid('Invalid key id'),
});

export const rotateBodySchema = z
    .object({
        keyId: z.string().uuid('Invalid key id').optional(),
        orgId: z.string().uuid('Invalid organisation id').optional(),
    })
    .default({});

export const revokeBodySchema = z.object({
    reason: z.enum(['suspected_compromise', 'other']),
    keyId: z.string().uuid('Invalid key id').optional(),
    orgId: z.string().uuid('Invalid organisation id').optional(),
});

export const listKeysQuerySchema = z.object({
    orgId: z.string().uuid('Invalid organisation id').optional(),
});

export const publicKeyParamsSchema = z.object({
    keyId: z.string().uuid('Invalid key id'),
    keyVersion: z.coerce.number().int('Invalid key version').min(1, 'Invalid key version'),
});

export type CreateKeyBody = z.infer<typeof createKeyBodySchema>;
export type UpdateKeyBody = z.infer<typeof updateKeyBodySchema>;
export type KeyIdParams = z.infer<typeof keyIdParamsSchema>;
export type RotateBody = z.infer<typeof rotateBodySchema>;
export type RevokeBody = z.infer<typeof revokeBodySchema>;
export type PublicKeyParams = z.infer<typeof publicKeyParamsSchema>;
export type ListKeysQuery = z.infer<typeof listKeysQuerySchema>;