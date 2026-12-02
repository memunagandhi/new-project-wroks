import nodemailer from "nodemailer";

// Sends via SMTP when SMTP_HOST is set; otherwise just logs. Never throws.
export async function sendMail({ to, subject, text, replyTo }) {
  if (!to) return { ok: false, reason: "no recipient" };
  if (!process.env.SMTP_HOST) {
    console.log(`[mail:not-sent] to=${to} subject="${subject}"\n${text}\n`);
    return { ok: false, reason: "SMTP not configured" };
  }
  try {
    const t = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
    await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text, replyTo });
    return { ok: true };
  } catch (e) {
    console.error("[mail:error]", e.message);
    return { ok: false, reason: e.message };
  }
}
