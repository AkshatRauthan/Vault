export { keyRouter } from './key.routes';
export { KeyService } from './key.instance';
export { KeyAuditModel } from './key-audit.model';
export { KeyVersionModel } from './key.model';
export { createKeyService } from './key.service';

export type { IKeyService, IKeyServiceDeps } from './key.service';
export type {
	IKeyContext,
	IKeyRepository,
	IKeyVersionRecord,
	IKeyVersionView,
	IPublicKeyBundle,
	KeyStatus,
	RevokeReason,
} from './key.types';