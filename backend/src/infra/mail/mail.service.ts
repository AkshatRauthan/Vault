import nodemailer, { type Transporter } from 'nodemailer';
import { StatusCodes } from 'http-status-codes';

import { CustomError, Logger } from '@shared';
import { MailConfig, ServerConfig } from '@vault/config';

let transporter: Transporter | null = null;

const getTransporter = (): Transporter | null => {
    if (!MailConfig.SMTP_HOST) return null;
    if (!transporter) {
        transporter = nodemailer.createTransport({
            host: MailConfig.SMTP_HOST,
            port: MailConfig.SMTP_PORT,
            secure: MailConfig.SMTP_SECURE,
            ...(MailConfig.SMTP_USER
                ? { auth: { user: MailConfig.SMTP_USER, pass: MailConfig.SMTP_PASS } }
                : {}),
        });
    }
    return transporter;
};

export const MailService = {
    async sendEmailVerificationOtp(params: { to: string; name: string; otp: string; ttlMinutes: number }): Promise<void> {
        const transport = getTransporter();
        if (!transport) {
            if (ServerConfig.NODE_ENV === 'production') {
                Logger.error('SMTP_HOST is not configured in production; cannot send verification OTP');
                throw new CustomError('Email service is unavailable', StatusCodes.SERVICE_UNAVAILABLE, false);
            }
            Logger.info('Email verification OTP (SMTP not configured; dev preview)', {
                to: params.to,
                otp: params.otp,
                ttlMinutes: params.ttlMinutes,
            });
            return;
        }

        const subject = `Your Vault verification code: ${params.otp}`;
        const text = [
            `Hi ${params.name},`,
            '',
            `Use this 6-digit code to verify your email address in Vault:`,
            '',
            `  ${params.otp}`,
            '',
            `This code expires in ${params.ttlMinutes} minutes. If you did not request this, you can safely ignore this email.`,
        ].join('\n');

        const html = `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #18181b;">
                <p style="font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: #71717a; margin: 0 0 8px;">Vault Email Verification</p>
                <h2 style="margin: 0 0 16px; font-size: 20px;">Verify your email address</h2>
                <p style="margin: 0 0 16px; line-height: 1.5;">Hi ${params.name.replace(/[<>&"]/g, '')}, enter this 6-digit code in Vault to verify your email:</p>
                <div style="background: #f4f4f5; border: 1px solid #e4e4e7; border-radius: 8px; padding: 16px; text-align: center; font-family: monospace; font-size: 28px; font-weight: 700; letter-spacing: 0.25em; margin: 0 0 16px;">
                    ${params.otp}
                </div>
                <p style="margin: 0; font-size: 13px; color: #71717a;">This code expires in ${params.ttlMinutes} minutes. If you didn't request it, you can ignore this message.</p>
            </div>
        `;

        try {
            await transport.sendMail({
                from: MailConfig.MAIL_FROM,
                to: params.to,
                subject,
                text,
                html,
            });
            Logger.info('Verification OTP email sent', { to: params.to });
        } catch (error) {
            Logger.error('Failed to send verification OTP email', {
                to: params.to,
                error: error instanceof Error ? error.message : String(error),
            });
            throw new CustomError('Failed to send verification email', StatusCodes.BAD_GATEWAY);
        }
    },

    async sendOrgInviteEmail(params: {
        to: string;
        recipientName: string;
        orgName: string;
        orgSlug: string;
        role: string;
        invitedByName: string;
        invitedByTag: string;
    }): Promise<void> {
        const transport = getTransporter();
        const subject = `Invitation to join ${params.orgName} on Vault`;
        const text = [
            `Hi ${params.recipientName},`,
            '',
            `${params.invitedByName} (@${params.invitedByTag}) invited you to join ${params.orgName} (@${params.orgSlug}) on Vault as ${params.role}.`,
            '',
            'Open Organisations in Vault to accept or decline this invitation.',
        ].join('\n');

        if (!transport) {
            Logger.info('Organisation invitation email (SMTP not configured; dev preview)', {
                to: params.to,
                orgName: params.orgName,
                role: params.role,
            });
            return;
        }

        try {
            await transport.sendMail({ from: MailConfig.MAIL_FROM, to: params.to, subject, text });
            Logger.info('Organisation invitation email sent', { to: params.to, orgSlug: params.orgSlug });
        } catch (error) {
            Logger.warn('Failed to send organisation invitation email', {
                to: params.to,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    },

    async sendOrgHeadJoinNotice(params: {
        to: string;
        ownerName: string;
        orgName: string;
        memberName: string;
        memberTag: string;
        role: string;
        outcome: 'joined_by_code' | 'accepted_invite' | 'declined_invite';
    }): Promise<void> {
        const transport = getTransporter();
        const actionLine =
            params.outcome === 'joined_by_code'
                ? `${params.memberName} (@${params.memberTag}) joined ${params.orgName} as ${params.role} using an invite code.`
                : params.outcome === 'accepted_invite'
                  ? `${params.memberName} (@${params.memberTag}) accepted the invitation and joined ${params.orgName} as ${params.role}.`
                  : `${params.memberName} (@${params.memberTag}) declined the invitation to join ${params.orgName}.`;

        const subject =
            params.outcome === 'declined_invite'
                ? `${params.memberName} declined your ${params.orgName} invitation`
                : `${params.memberName} joined ${params.orgName} on Vault`;

        const text = [`Hi ${params.ownerName},`, '', actionLine].join('\n');

        if (!transport) {
            Logger.info('Organisation head notice email (SMTP not configured; dev preview)', {
                to: params.to,
                outcome: params.outcome,
                orgName: params.orgName,
                memberTag: params.memberTag,
            });
            return;
        }

        try {
            await transport.sendMail({ from: MailConfig.MAIL_FROM, to: params.to, subject, text });
            Logger.info('Organisation head notice email sent', { to: params.to, outcome: params.outcome });
        } catch (error) {
            Logger.warn('Failed to send organisation head notice email', {
                to: params.to,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    },

    async sendCosignReminderEmail(params: {
        to: string;
        signerName: string;
        requesterName: string;
        documentName: string;
        note?: string;
        expiresAt?: Date;
    }): Promise<void> {
        const transport = getTransporter();
        const subject = `Reminder: co-sign "${params.documentName}" on Vault`;
        const deadlineLine = params.expiresAt ? `\nSigning deadline: ${params.expiresAt.toDateString()}` : '';
        const noteLine = params.note ? `\nNote from ${params.requesterName}: "${params.note}"` : '';
        const text = `Hi ${params.signerName},\n\n${params.requesterName} sent a reminder requesting your co-signature on "${params.documentName}".${deadlineLine}${noteLine}\n\nOpen your Co-Sign Inbox in Vault to review and sign.\n\n— Vault`;

        if (!transport) {
            Logger.info('Co-sign reminder email (SMTP not configured; dev preview)', {
                to: params.to,
                documentName: params.documentName,
            });
            return;
        }

        try {
            await transport.sendMail({ from: MailConfig.MAIL_FROM, to: params.to, subject, text });
            Logger.info('Co-sign reminder email sent', { to: params.to, documentName: params.documentName });
        } catch (error) {
            Logger.warn('Failed to send co-sign reminder email', {
                to: params.to,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    },
};
