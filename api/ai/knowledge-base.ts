import {
  extractBearerToken,
  hasRoleAtLeast,
  verifyFirebaseRequestActor,
} from '../../server/firebaseAuthGuard.js';
import {
  listSolarKbFromFirestore,
  upsertSolarKbInFirestore,
} from '../../server/firestoreRest.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (req.method === 'GET') {
    const idToken = extractBearerToken(req?.headers);
    let includeUnpublished = false;

    if (idToken) {
      const actor = await verifyFirebaseRequestActor(req);
      if (actor.authenticated && hasRoleAtLeast(actor.role, 'editor')) {
        includeUnpublished = true;
      }
    }

    const result = await listSolarKbFromFirestore(
      includeUnpublished ? idToken : undefined,
      includeUnpublished
    );
    res.status(200).json({
      ok: true,
      articles: result.articles,
    });
    return;
  }

  if (req.method === 'POST') {
    const actor = await verifyFirebaseRequestActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'المصادقة مطلوبة.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'editor')) {
      res.status(403).json({ ok: false, error: 'لا تملك صلاحية تعديل قاعدة المعرفة.' });
      return;
    }

    let body: Record<string, any> = {};
    try {
      body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    } catch {
      res.status(400).json({ ok: false, error: 'Invalid knowledge base payload' });
      return;
    }

    const incomingList = Array.isArray(body.articles)
      ? body.articles
      : body.article && typeof body.article === 'object'
        ? [body.article]
        : [];

    if (incomingList.length === 0) {
      res.status(400).json({ ok: false, error: 'Invalid knowledge base payload' });
      return;
    }

    if (body.replaceAll === true && !hasRoleAtLeast(actor.role, 'admin')) {
      res.status(403).json({
        ok: false,
        error: 'استبدال قاعدة المعرفة بالكامل مقتصر على المدراء.',
      });
      return;
    }

    const idToken = extractBearerToken(req?.headers) || '';
    const saved = await upsertSolarKbInFirestore({
      idToken,
      rawArticles: incomingList,
      replaceAll: body.replaceAll === true,
      canDelete: hasRoleAtLeast(actor.role, 'admin'),
    });

    if (!saved.ok) {
      res.status(saved.status === 400 ? 400 : 502).json({
        ok: false,
        error:
          saved.status === 400
            ? 'Invalid knowledge base payload'
            : 'تعذر حفظ المقالات في قاعدة المعرفة.',
      });
      return;
    }

    res.status(200).json({ ok: true, articles: saved.articles });
    return;
  }

  res.status(405).json({ ok: false, error: 'Method Not Allowed' });
}
