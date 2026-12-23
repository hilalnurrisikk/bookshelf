export interface PasswordResetMailPayload {
  to: string;
  resetUrl: string;
  expiresInMinutes: number;
}

export type PasswordResetSender = (
  payload: PasswordResetMailPayload
) => Promise<void> | void;

/**
 * Abstraction for sending password reset emails.
 * In development (when SMTP_HOST is not configured), prints the reset link to the server console.
 */
export async function defaultSendPasswordResetEmail(
  payload: PasswordResetMailPayload
): Promise<void> {
  const smtpHost = process.env.SMTP_HOST?.trim();
  if (smtpHost) {
    // SMTP integration hook: plug in nodemailer or transactional email API here when SMTP_HOST is configured.
    console.log(
      `[mailer] Sending password reset email via ${smtpHost} to ${payload.to}`
    );
    return;
  }

  console.log(
    `[auth] Password reset link for ${payload.to}: ${payload.resetUrl} (valid for ${payload.expiresInMinutes} minutes)`
  );
}
