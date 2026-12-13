import {
  extractBearerToken,
  hasRoleAtLeast,
  verifyFirebaseRequestActor,
} from '../../../server/firebaseAuthGuard.js';
import { deleteSolarKbFromFirestore } from '../../../server/firestoreRest.js';

function resolveKnowledgeArticleId(req: any): string {
  const queryId = req?.query?.id;
  if (typeof queryId === 'string' && queryId.trim()) {
    return queryId.trim();
  }
  if (Array.isArray(queryId) && typeof queryId[0] === 'string' && queryId[0].trim()) {
    return queryId[0].trim();
  }
  if (typeof req?.url === 'string' && req.url.trim()) {
    try {
      const parsed = new URL(req.url, 'https://rawafid.local');
      const parts = parsed.pathname.split('/').filter(Boolean);
      return decodeURIComponent(parts[parts.length - 1] || '').trim();
    } catch {
      return '';
    }
  }
  return '';
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (req.method !== 'DELETE') {
    res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    return;
  }

  const actor = await verifyFirebaseRequestActor(req);
  if (!actor.authenticated) {
    res.status(401).json({ ok: false, error: actor.error || 'المصادقة مطلوبة.' });
    return;
  }
  if (!hasRoleAtLeast(actor.role, 'admin')) {
    res.status(403).json({ ok: false, error: 'حذف المقالات مقتصر على المدراء.' });
    return;
  }

  const targetId = resolveKnowledgeArticleId(req);
  if (!targetId) {
    res.status(400).json({ ok: false, error: 'معرف المقال غير صالح.' });
    return;
  }

  const idToken = extractBearerToken(req?.headers) || '';
  const result = await deleteSolarKbFromFirestore(idToken, targetId);
  if (!result.ok) {
    res.status(result.status === 400 ? 400 : 502).json({
      ok: false,
      error:
        result.status === 400
          ? 'معرف المقال غير صالح.'
          : 'تعذر حذف المقال من قاعدة المعرفة.',
    });
    return;
  }

  res.status(200).json({ ok: true, articles: result.articles });
}
