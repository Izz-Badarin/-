import {
  extractBearerToken,
  hasRoleAtLeast,
  verifyFirebaseRequestActor,
} from '../../server/firebaseAuthGuard.js';
import {
  createAiUsageLogInFirestore,
  listAiUsageLogsFromFirestore,
} from '../../server/firestoreRest.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (req.method === 'GET') {
    const actor = await verifyFirebaseRequestActor(req);
    if (!actor.authenticated) {
      res.status(401).json({
        ok: false,
        error: actor.error || 'المصادقة مطلوبة لعرض سجلات الاستخدام.',
      });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'admin')) {
      res.status(403).json({
        ok: false,
        error: 'عرض سجلات استخدام الذكاء الاصطناعي مقتصر على المدراء.',
      });
      return;
    }

    const idToken = extractBearerToken(req?.headers);
    const result = await listAiUsageLogsFromFirestore(idToken || '', 80);
    if (!result.ok) {
      res.status(502).json({
        ok: false,
        error: 'تعذر قراءة سجلات الاستخدام من قاعدة البيانات حالياً.',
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
        error: actor.error || 'المصادقة مطلوبة لتسجيل استخدام الذكاء الاصطناعي.',
      });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'viewer')) {
      res.status(403).json({
        ok: false,
        error: 'لا تملك صلاحية تسجيل استخدام الذكاء الاصطناعي.',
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
    const created = await createAiUsageLogInFirestore(
      {
        userLabel: actor.email || 'staff',
        requestCount: body.requestCount,
        charCount: body.charCount,
        status: body.status,
        provider: body.provider,
        mode: body.mode,
        systemType: body.systemType,
        errorReason: body.errorReason,
      },
      idToken
    );

    if (!created.ok) {
      res.status(502).json({
        ok: false,
        error: 'تعذر حفظ سجل استخدام الذكاء الاصطناعي في قاعدة البيانات.',
      });
      return;
    }

    res.status(200).json({ ok: true, log: created.log });
    return;
  }

  res.status(405).json({ ok: false, error: 'Method Not Allowed' });
}
