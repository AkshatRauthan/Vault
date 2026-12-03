/**
 * The seam between format-neutral signing code and format-specific document code. A handler knows one
 * document type: how to recognise it, whether it may be signed, and what content evidence it can offer.
 * Everything else (hashing, chunking, the Merkle tree, signing, verification) works on bytes and is shared.
 * Adding a format means adding a handler; nothing in core/crypto or core/sign changes.
 */

/** Content evidence beyond raw bytes (for PDFs: the text-evidence tree of vault-pdf-paragraph-v1). */
export interface IContentEvidence {
	/** The profile this evidence belongs to, e.g. "vault-pdf-text-v1". */
	profile: string;
	normalization: string;
	/** Number of pages represented by the evidence. */
	unitCount: number;
	/** Number of paragraph leaves, when this handler uses paragraph-level evidence. */
	segmentCount?: number;
	segmentation?: string;
	canonicalization?: string;
	root: string;
	/** Leaf hashes in order (hex); retained where a profile stores them directly (legacy page-text evidence). */
	leafHashes: string[];
	/**
	 * The raw per-unit content (e.g. a PDF's paragraph index), opaque here since core/sign stays
	 * format-agnostic. Only present when the caller wants to retain it (e.g. to encrypt and store for
	 * a later word-level diff); handlers populate it but core/sign never looks inside it.
	 */
	rawUnits?: unknown;
}

export interface IPreflightAcceptance {
	accepted: true;
	mediaType: string;
	/** Goes into manifest.preflight.policy. */
	policy: string;
	/** Goes into manifest.preflight.parser: the exact tools and versions used. */
	parser: string;
	/** Present when the document can be signed under the handler's content profile. */
	contentEvidence?: IContentEvidence;
	/** Why content evidence is absent. The caller must tell the user: never silently downgrade. */
	contentEvidenceUnavailableReason?: string;
}

export interface IPreflightRefusal {
	accepted: false;
	/** Machine-readable reason, e.g. "encrypted". */
	reason: string;
	detail?: string;
}

export interface IDocumentHandler {
	readonly mediaType: string;
	/** Recognises the format from the first bytes. The client's Content-Type header is never trusted. */
	sniff(head: Buffer): boolean;
	/**
	 * Decides whether the document may be signed. Resolves to a refusal for documents that break policy.
	 * REJECTS (throws) if the analysis itself could not run (missing tool, crash): callers must treat that
	 * as "not signed", never as a pass.
	 */
	preflight(file: Buffer): Promise<IPreflightAcceptance | IPreflightRefusal>;
}