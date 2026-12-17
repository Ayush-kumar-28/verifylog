import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

let cachedTransporter = null;

function getTransporter() {
  if (!env.smtpHost) return null;
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: Number.isFinite(env.smtpPort) ? env.smtpPort : 587,
      secure: env.smtpPort === 465,
      ...(env.smtpUser
        ? {
            auth: {
              user: env.smtpUser,
              pass: env.smtpPass,
            },
          }
        : {}),
    });
  }
  return cachedTransporter;
}

/**
 * Sends a transactional email via SMTP when configured, or logs a local preview in dev mode.
 */
export async function sendTransactionalEmail({ to, subject, text, html, previewUrl }) {
  const transporter = getTransporter();
  if (!transporter) {
    console.info(`[Mailer:DevConsole] To=${to} | Subject="${subject}" | Link=${previewUrl || '(none)'}`);
    return {
      delivered: 'console',
      previewUrl: env.nodeEnv !== 'production' ? previewUrl || null : null,
    };
  }

  await transporter.sendMail({
    from: env.smtpFrom,
    to,
    subject,
    text,
    html,
  });

  return {
    delivered: 'smtp',
    previewUrl: null,
  };
}
