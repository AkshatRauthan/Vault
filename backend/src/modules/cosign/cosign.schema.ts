import { z } from 'zod';

export const createSignatureRequestBodySchema = z.object({
    documentId: z.string().uuid('Invalid document id'),
    versionId: z.string().uuid('Invalid version id'),
    /** Target org member's userId, @tag, or email. */
    identifier: z.string().trim().min(1, 'Signer identifier is required').max(254, 'Identifier is too long'),
    note: z.string().trim().max(240, 'Note must be 240 characters or fewer').optional(),
    expiresAt: z.coerce.date().optional(),
});

export const cosignRequestParamsSchema = z.object({
    requestId: z.string().uuid('Invalid request id'),
});

export const cosignVersionParamsSchema = z.object({
    documentId: z.string().uuid('Invalid document id'),
    versionId: z.string().uuid('Invalid version id'),
});

export type CreateSignatureRequestBody = z.infer<typeof createSignatureRequestBodySchema>;
export type CosignRequestParams = z.infer<typeof cosignRequestParamsSchema>;
export type CosignVersionParams = z.infer<typeof cosignVersionParamsSchema>;
