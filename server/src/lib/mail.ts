import nodemailer from 'nodemailer';

export interface Mail { to: string; subject: string; text: string }
export interface Mailer { send(mail: Mail): Promise<void> }

/** SMTP when SMTP_URL is set; otherwise prints the email (development only, enforced in config). */
export function createMailer(smtpUrl: string, from: string): Mailer {
  if (!smtpUrl) {
    return {
      async send(m) {
        console.log(`\n--- email (dev, not sent) ---\nTo: ${m.to}\nSubject: ${m.subject}\n\n${m.text}\n-----------------------------\n`);
      },
    };
  }
  const transport = nodemailer.createTransport(smtpUrl);
  return {
    async send(m) {
      await transport.sendMail({ from, to: m.to, subject: m.subject, text: m.text });
    },
  };
}

export function verifyEmailMail(to: string, link: string): Mail {
  return {
    to,
    subject: 'Confirm your Money Manager email',
    text: `Confirm this email address for your Money Manager account:\n\n${link}\n\nThe link works once and expires in 48 hours. If you did not create an account, ignore this email.`,
  };
}

export function resetPasswordMail(to: string, link: string): Mail {
  return {
    to,
    subject: 'Reset your Money Manager password',
    text: `Someone asked to reset the password of your Money Manager account. To choose a new password, open:\n\n${link}\n\nThe link works once and expires in 1 hour. Afterwards all your devices are signed out.\nIf this was not you, ignore this email; your password stays the same.`,
  };
}
