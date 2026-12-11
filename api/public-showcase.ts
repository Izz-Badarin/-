import { hasRoleAtLeast, verifyFirebaseRequestActor } from '../server/firebaseAuthGuard.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  if (req.method === 'POST') {
    const actor = await verifyFirebaseRequestActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ error: actor.error || 'المصادقة مطلوبة.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'editor')) {
      res.status(403).json({ error: 'لا تملك صلاحية تحديث الكتالوج العام.' });
      return;
    }
    res.status(200).json({ ok: true, persistedVia: 'api' });
    return;
  }
  res.status(200).json({ snapshot: null });
}
