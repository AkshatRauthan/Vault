import { IOpenBaoHttp, OpenBaoError } from './openbao.http';

const NAME_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
const CIPHERTEXT_PATTERN = /^vault:v\d+:[A-Za-z0-9+/]+={0,2}$/;
/** Encrypt/decrypt responses carry the whole payload (base64), so they need far more room than key calls. */
const BULK_RESPONSE_LIMIT_BYTES = 64 * 1024 * 1024;

/**
 * Encrypt/decrypt through one OpenBao Transit key (AES-256-GCM). The key itself never leaves OpenBao.
 * The key is created by the bootstrap script, not here: the app token is only allowed to encrypt and
 * decrypt with it, never to create, rotate, export or reconfigure it.
 *
 * Ciphertexts carry the key version ("vault:v1:..."), so the key can be rotated later and old
 * ciphertexts still decrypt.
 */
export const createEncryptionClient = (http: IOpenBaoHttp, mount: string, keyName: string) => {
	if (!NAME_PATTERN.test(keyName)) throw new OpenBaoError('Invalid encryption key name', null);

	return {
		async encrypt(plaintext: Uint8Array): Promise<string> {
			const { body } = await http.request<{ data?: { ciphertext?: string } }>(
				'POST',
				`${mount}/encrypt/${keyName}`,
				{ plaintext: Buffer.from(plaintext).toString('base64') },
				{ maxResponseBytes: BULK_RESPONSE_LIMIT_BYTES },
			);
			const ciphertext = body?.data?.ciphertext;
			if (!ciphertext || !CIPHERTEXT_PATTERN.test(ciphertext)) {
				throw new OpenBaoError('Unexpected ciphertext format from OpenBao', null);
			}
			return ciphertext;
		},

		async decrypt(ciphertext: string): Promise<Buffer> {
			if (!CIPHERTEXT_PATTERN.test(ciphertext)) throw new OpenBaoError('Malformed ciphertext', null);
			const { body } = await http.request<{ data?: { plaintext?: string } }>(
				'POST',
				`${mount}/decrypt/${keyName}`,
				{ ciphertext },
				{ maxResponseBytes: BULK_RESPONSE_LIMIT_BYTES },
			);
			const plaintext = body?.data?.plaintext;
			if (typeof plaintext !== 'string') throw new OpenBaoError('Unexpected plaintext format from OpenBao', null);
			return Buffer.from(plaintext, 'base64');
		},
	};
};

export type IEncryptionClient = ReturnType<typeof createEncryptionClient>;