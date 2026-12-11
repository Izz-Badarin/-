import process from 'node:process';
import nodemailer from 'nodemailer';

const DEFAULT_RECIPIENTS: string[] = [];

function isValidEmailAddress(val: unknown): val is string {
  return typeof val === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveRecipients(): string[] {
  const fromEnv = (process.env.INQUIRY_RECIPIENT_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(isValidEmailAddress);
  return fromEnv.length > 0 ? fromEnv : DEFAULT_RECIPIENTS;
}

import { hasRoleAtLeast, verifyFirebaseRequestActor } from '../server/firebaseAuthGuard.js';

export default async function handler(req: any, res: any) {
  if (req.method === 'GET') {
    const actor = await verifyFirebaseRequestActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ error: actor.error || 'المصادقة مطلوبة.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'editor')) {
      res.status(403).json({ error: 'لا تملك صلاحية عرض طلبات العملاء.' });
      return;
    }
    const emailConfigured = Boolean(
      (process.env.SMTP_USER && process.env.SMTP_PASS) || process.env.RESEND_API_KEY
    );
    const provider =
      process.env.SMTP_USER && process.env.SMTP_PASS
        ? 'smtp'
        : process.env.RESEND_API_KEY
          ? 'resend'
          : 'none';
    res.status(200).json({ inquiries: [], emailConfigured, provider });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
    const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 32) : '';
    const company = typeof body.company === 'string' ? body.company.trim().slice(0, 120) : '';
    const city = typeof body.city === 'string' ? body.city.trim().slice(0, 80) : '';
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 800) : '';
    const itemsSummary: string[] = Array.isArray(body.itemsSummary)
      ? body.itemsSummary.slice(0, 25).map((x: unknown) => String(x || '').slice(0, 180))
      : [];

    if (name.length < 2 || phone.length < 7) {
      res.status(400).json({ error: 'يرجى إدخال الاسم ورقم الهاتف الصحيحين.' });
      return;
    }

    const id = `inq-${Date.now()}`;
    const createdAt = new Date().toISOString();
    const recipients = resolveRecipients();
    const subject = `طلب معاينة / عرض سعر جديد من الموقع — ${name} (${phone})`;

    const htmlItems =
      itemsSummary.length > 0
        ? itemsSummary.map((item) => `<li>${escapeHtml(item)}</li>`).join('')
        : '<li>طلب معاينة ميدانية أو استشارة عامة</li>';

    const html = `
      <div dir="rtl" style="font-family: Arial, Tahoma, sans-serif; background:#f8fafc; padding:24px; color:#0f172a;">
        <div style="max-width:600px; margin:0 auto; background:#ffffff; border:1px solid #cbd5e1; border-radius:14px; overflow:hidden;">
          <div style="background:#0f172a; color:#f59e0b; padding:18px 24px;">
            <h2 style="margin:0; font-size:18px;">طلب معاينة / استفسار جديد — الروافد لحلول الطاقة البديلة</h2>
          </div>
          <div style="padding:20px 24px; font-size:14px; line-height:1.8;">
            <p><strong>الاسم:</strong> ${escapeHtml(name)}</p>
            <p><strong>رقم الهاتف:</strong> <span dir="ltr">${escapeHtml(phone)}</span></p>
            ${company ? `<p><strong>الموقع / المنشأة:</strong> ${escapeHtml(company)}</p>` : ''}
            ${city ? `<p><strong>المدينة / المنطقة:</strong> ${escapeHtml(city)}</p>` : ''}
            <p><strong>البنود المطلوبة:</strong></p>
            <ul>${htmlItems}</ul>
            ${notes ? `<p><strong>ملاحظات:</strong><br/>${escapeHtml(notes)}</p>` : ''}
            <hr />
            <p style="font-size:12px; color:#64748b;">${escapeHtml(id)} · ${escapeHtml(createdAt)}</p>
          </div>
        </div>
      </div>
    `;

    let emailDelivered = false;
    let emailProvider = 'none';

    if (process.env.SMTP_USER && process.env.SMTP_PASS) {
      try {
        const smtpUser = process.env.SMTP_USER.trim();
        const smtpHost =
          process.env.SMTP_HOST?.trim() ||
          (smtpUser.toLowerCase().endsWith('@gmail.com') ? 'smtp.gmail.com' : '');
        const smtpPort = Number(process.env.SMTP_PORT) || (smtpHost === 'smtp.gmail.com' ? 465 : 587);
        if (smtpHost) {
          const transporter = nodemailer.createTransport({
            host: smtpHost,
            port: smtpPort,
            secure: smtpPort === 465,
            auth: { user: smtpUser, pass: process.env.SMTP_PASS.trim() },
          });
          await transporter.sendMail({
            from: `"الروافد لحلول الطاقة البديلة" <${smtpUser}>`,
            to: recipients.join(', '),
            subject,
            html,
          });
          emailDelivered = true;
          emailProvider = 'smtp';
        }
      } catch {
        emailProvider = 'smtp';
      }
    } else if (process.env.RESEND_API_KEY) {
      try {
        const r = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY.trim()}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: 'Rawafid Energy <onboarding@resend.dev>',
            to: recipients,
            subject,
            html,
          }),
        });
        emailDelivered = r.ok;
        emailProvider = 'resend';
      } catch {
        emailProvider = 'resend';
      }
    }

    res.status(200).json({ ok: true, id, emailDelivered, emailProvider });
  } catch {
    res.status(500).json({ error: 'تعذر معالجة طلب الاستفسار.' });
  }
}
