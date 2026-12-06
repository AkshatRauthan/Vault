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
};
