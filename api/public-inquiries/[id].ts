import { hasRoleAtLeast, verifyFirebaseRequestActor } from '../../server/firebaseAuthGuard.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'PATCH' && req.method !== 'DELETE') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }
  const actor = await verifyFirebaseRequestActor(req);
  if (!actor.authenticated) {
    res.status(401).json({ error: actor.error || 'المصادقة مطلوبة.' });
    return;
  }
  const requiredRole = req.method === 'DELETE' ? 'admin' : 'editor';
  if (!hasRoleAtLeast(actor.role, requiredRole)) {
    res.status(403).json({ error: 'لا تملك الصلاحية المطلوبة.' });
    return;
  }
  res.status(200).json({ ok: true, persistedVia: 'api' });
}
