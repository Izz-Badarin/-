import {
  extractBearerToken,
  hasRoleAtLeast,
  verifyFirebaseRequestActor,
} from '../../server/firebaseAuthGuard.js';
import { createAuditLogInFirestore } from '../../server/firestoreRest.js';
import { handleFinancialConsultantRequest } from '../../server/financialConsultant.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    return;
  }

  const actor = await verifyFirebaseRequestActor(req);
  if (!actor.authenticated) {
    res.status(401).json({
      ok: false,
      error: actor.error || 'المصادقة مطلوبة للوصول إلى المستشار المالي الذكي.',
    });
    return;
  }

  const idToken = extractBearerToken(req?.headers);
  if (!hasRoleAtLeast(actor.role, 'admin')) {
    if (idToken) {
      await createAuditLogInFirestore(idToken, {
        entityType: 'security',
        entityId: 'api-ai-financial-consultant',
        entityName: 'المستشار المالي الذكي (API)',
        operationType: 'permission_denied',
        reason: `محاولة وصول غير مصرح بها من الدور (${actor.role})`,
        performedBy: actor.email,
        performedByName: actor.displayName,
        performedByRole: actor.role,
        status: 'failed',
      }).catch(() => {
        // Non-blocking audit logging failure should not mask authorization response
      });
    }
    res.status(403).json({
      ok: false,
      error: 'تحليل البيانات المالية مقتصر على المدراء فقط.',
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

  try {
    const outcome = await handleFinancialConsultantRequest({
      body,
      actorKey: actor.email || 'staff',
    });
    if (outcome.retryAfterSeconds) {
      res.setHeader('Retry-After', String(outcome.retryAfterSeconds));
    }
    res.status(outcome.statusCode).json(outcome.payload);
  } catch {
    res.status(500).json({
      error: 'حدث خطأ أثناء تحليل البيانات المالية عبر الذكاء الاصطناعي.',
    });
  }
}
