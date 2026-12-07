import { z } from 'zod';

export const DependencyCheckSchema = z.object({
  status: z.enum(['up', 'down', 'degraded']),
  state: z.string(),
  latencyMs: z.number().nonnegative().optional(),
  reason: z.string().optional(),
});

export const HealthReportSchema = z.object({
  status: z.enum(['ok', 'degraded', 'down']),
  timestamp: z.string(),
  uptimeSec: z.number().nonnegative().optional(),
  dependencies: z.record(z.string(), DependencyCheckSchema).optional(),
  checks: z.record(z.string(), DependencyCheckSchema).optional(),
}).passthrough();

export const ErrorEnvelopeSchema = z.object({
  message: z.string().min(1),
  statusCode: z.number().int().optional(),
  error: z.string().optional(),
  stack: z.undefined().optional(),
}).passthrough();

export const AuthUserSchema = z.object({
  userId: z.string().min(1),
  name: z.string().min(1),
  tag: z.string().min(1),
  email: z.string().email(),
  emailVerified: z.boolean().optional(),
  totpEnabled: z.boolean().optional(),
  avatarUrl: z.string().nullable().optional(),
}).passthrough();

export const AuthResponseSchema = z.object({
  user: AuthUserSchema,
  csrfToken: z.string().min(1).optional(),
  requiresTotp: z.boolean().optional(),
}).passthrough();

export const SessionRecordSchema = z.object({
  ref: z.string().min(1).optional(),
  id: z.string().min(1).optional(),
  current: z.boolean().optional(),
  createdAt: z.string().optional(),
}).passthrough();

export const TotpSetupSchema = z.object({
  secret: z.string().min(8),
  otpauthUri: z.string().startsWith('otpauth://'),
}).passthrough();

export const KeyRecordSchema = z.object({
  keyId: z.string().min(1),
  name: z.string().min(1),
  keyVersion: z.number().int().positive(),
  status: z.enum(['active', 'retired', 'revoked']),
  publicKey: z.string().optional(),
  certificate: z.unknown().optional(),
}).passthrough();

export const UploadAcceptedSchema = z.object({
  accepted: z.literal(true).optional(),
  document: z.object({
    documentId: z.string().min(1),
    displayName: z.string().min(1),
  }).passthrough().optional(),
  version: z.object({
    versionId: z.string().min(1),
    documentId: z.string().min(1),
    versionNumber: z.number().int().positive(),
    mediaType: z.string().min(1),
    sha256: z.string().length(64),
    sizeBytes: z.number().int().nonnegative(),
  }).passthrough(),
  proof: z.object({
    manifest: z.object({
      schema: z.string(),
      profile: z.string(),
    }).passthrough(),
    signature: z.string().min(1),
    certificate: z.unknown(),
  }).passthrough(),
}).passthrough();

export const UploadRejectedSchema = z.object({
  accepted: z.literal(false),
  reason: z.string().min(1),
  detail: z.string().optional(),
}).passthrough();

export const ParagraphChangeSchema = z.object({
  status: z.enum(['added', 'removed', 'modified', 'moved']),
  segmentId: z.string().optional(),
  page: z.number().int().positive().optional(),
  original: z.object({
    page: z.number().int().positive().optional(),
    text: z.string().optional(),
  }).passthrough().optional(),
  current: z.object({
    page: z.number().int().positive().optional(),
    text: z.string().optional(),
  }).passthrough().optional(),
  words: z.array(z.object({
    status: z.enum(['unchanged', 'added', 'removed']),
    text: z.string(),
  })).optional(),
}).passthrough();

export const VerificationResultSchema = z.object({
  mediaType: z.string().optional(),
  documentId: z.string().optional(),
  versionId: z.string().optional(),
  byteEvidence: z.object({
    certificateValid: z.boolean(),
    signerBinding: z.boolean(),
    signatureValid: z.boolean(),
    keyStatus: z.enum(['active', 'retired', 'revoked', 'unknown']),
    indexTrusted: z.boolean(),
    byteIdentical: z.boolean(),
    firstDifferingChunk: z.number().int().nullable(),
    differingChunks: z.array(z.unknown()),
    reasons: z.array(z.string()),
    localization: z.string(),
  }).passthrough(),
  paragraphEvidence: z.object({
    indexTrusted: z.boolean(),
    rootMatches: z.boolean(),
    pageCountMatches: z.boolean(),
    segmentCountMatches: z.boolean(),
    originalPageCount: z.number().int().nonnegative(),
    candidatePageCount: z.number().int().nonnegative(),
    originalSegmentCount: z.number().int().nonnegative(),
    candidateSegmentCount: z.number().int().nonnegative(),
    changes: z.array(ParagraphChangeSchema),
  }).passthrough().optional(),
  paragraphEvidenceUnavailableReason: z.string().optional(),
  cosignatures: z.array(z.unknown()).optional(),
}).passthrough();

export const OrganisationSchema = z.object({
  orgId: z.string().min(1),
  name: z.string().min(1),
  slug: z.string().optional(),
  role: z.enum(['owner', 'admin', 'member']).optional(),
}).passthrough();

export const CosignRequestSchema = z.object({
  requestId: z.string().min(1),
  documentId: z.string().min(1),
  versionId: z.string().min(1),
  orgId: z.string().min(1),
  status: z.enum(['pending', 'signed', 'declined', 'revoked']),
}).passthrough();
