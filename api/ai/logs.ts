import {
  extractBearerToken,
  hasRoleAtLeast,
  verifyFirebaseRequestActor,
} from '../../server/firebaseAuthGuard.js';
import {
  createAiLogInFirestore,
  listAiLogsFromFirestore,
} from '../../server/firestoreRest.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (req.method === 'GET') {
    const actor = await verifyFirebaseRequestActor(req);
    if (!actor.authenticated) {
      res.status(401).json({
        ok: false,
        error: actor.error || 'المصادقة مطلوبة لعرض سجلات الذكاء الاصطناعي.',
      });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'admin')) {
      res.status(403).json({
        ok: false,
        error: 'عرض سجلات الذكاء الاصطناعي مقتصر على المدراء.',
      });
      return;
    }

    const idToken = extractBearerToken(req?.headers);
    const result = await listAiLogsFromFirestore(idToken || '', 80);
    if (!result.ok) {
      res.status(502).json({
        ok: false,
        error: 'تعذر قراءة سجلات الذكاء الاصطناعي من قاعدة البيانات حالياً.',
      });
      return;
    }
    res.status(200).json({ ok: true, logs: result.logs });
    return;
  }

  if (req.method === 'POST') {
    const actor = await verifyFirebaseRequestActor(req);
    if (!actor.authenticated) {
      res.status(401).json({
        ok: false,
        error: actor.error || 'المصادقة مطلوبة لتسجيل أحداث الذكاء الاصطناعي.',
      });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'viewer')) {
      res.status(403).json({
        ok: false,
        error: 'لا تملك صلاحية تسجيل أحداث الذكاء الاصطناعي.',
      });
      return;
    }

    let body: Record<string, any> = {};
    try {
      body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    } catch {
      res.status(400).json({ ok: false, error: 'تنسيق الطلب غير صالح.' });
      return;
    }

    const idToken = extractBearerToken(req?.headers);
    const created = await createAiLogInFirestore(
      {
        provider: body.provider,
        status: body.status,
        error: body.error,
        responseTime: body.responseTime,
        userId: actor.email || 'staff',
      },
      idToken
    );

    if (!created.ok) {
      res.status(502).json({
        ok: false,
        error: 'تعذر حفظ سجل الذكاء الاصطناعي في قاعدة البيانات.',
      });
      return;
    }

    res.status(200).json({ ok: true, log: created.log });
    return;
  }

  res.status(405).json({ ok: false, error: 'Method Not Allowed' });
}
