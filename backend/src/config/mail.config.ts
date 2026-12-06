import { getEnv, getPositiveInteger } from '@shared';

export const MailConfig = {
    SMTP_HOST: getEnv('SMTP_HOST', ''),
    SMTP_PORT: getPositiveInteger('SMTP_PORT', '587'),
    SMTP_SECURE: getEnv('SMTP_SECURE', 'false') === 'true',
    SMTP_USER: getEnv('SMTP_USER', ''),
    SMTP_PASS: getEnv('SMTP_PASS', ''),
    MAIL_FROM: getEnv('MAIL_FROM', 'Vault <no-reply@vault.local>'),
} as const;
