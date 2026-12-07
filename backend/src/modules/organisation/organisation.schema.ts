import { z } from 'zod';

export const orgSlugSchema = z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_-]{2,29}$/, 'Slug must be 3–30 lowercase characters (letters, numbers, _ or -), starting with a letter');

export const createOrgBodySchema = z.object({
    name: z.string().trim().min(2, 'Organisation name must be at least 2 characters').max(100, 'Name is too long'),
    slug: orgSlugSchema,
    description: z.string().trim().max(300, 'Description is too long').optional(),
});

export const updateOrgBodySchema = z.object({
    name: z.string().trim().min(2, 'Organisation name must be at least 2 characters').max(100, 'Name is too long').optional(),
    description: z.string().trim().max(300, 'Description is too long').optional(),
});

export const createInviteBodySchema = z.object({
    role: z.enum(['admin', 'member', 'viewer']).default('member'),
    expiresInHours: z.coerce.number().int().min(1).max(24 * 30).default(72),
    maxUses: z.coerce.number().int().min(1).max(1000).optional(),
});

export const createDirectInviteBodySchema = z.object({
    identifier: z.string().trim().min(1, 'User @tag or email is required').max(254, 'Identifier is too long'),
    role: z.enum(['admin', 'member', 'viewer']).default('member'),
    expiresInHours: z.coerce.number().int().min(1).max(24 * 30).default(72),
});

export const invitationIdParamsSchema = z.object({
    inviteId: z.string().uuid('Invalid invitation id'),
});

export const joinOrgBodySchema = z.object({
    code: z.string().trim().min(4, 'Invite code is required').max(128, 'Invite code is too long'),
});

export const updateMemberRoleBodySchema = z.object({
    role: z.enum(['owner', 'admin', 'member', 'viewer']),
});

export const orgParamsSchema = z.object({
    orgId: z.string().uuid('Invalid organisation id'),
});

export const orgInviteParamsSchema = orgParamsSchema.extend({
    inviteId: z.string().uuid('Invalid invite id'),
});

export const orgMemberParamsSchema = orgParamsSchema.extend({
    memberUserId: z.string().uuid('Invalid user id'),
});

export type CreateOrgBody = z.infer<typeof createOrgBodySchema>;
export type UpdateOrgBody = z.infer<typeof updateOrgBodySchema>;
export type CreateInviteBody = z.infer<typeof createInviteBodySchema>;
export type CreateDirectInviteBody = z.infer<typeof createDirectInviteBodySchema>;
export type InvitationIdParams = z.infer<typeof invitationIdParamsSchema>;
export type JoinOrgBody = z.infer<typeof joinOrgBodySchema>;
export type UpdateMemberRoleBody = z.infer<typeof updateMemberRoleBodySchema>;
export type OrgParams = z.infer<typeof orgParamsSchema>;
export type OrgInviteParams = z.infer<typeof orgInviteParamsSchema>;
export type OrgMemberParams = z.infer<typeof orgMemberParamsSchema>;
