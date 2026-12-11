import process from 'node:process';
import {
  getEnergyConsultantMonitorSnapshot,
  isRealSecret,
  resolveGeminiApiKey,
  resolveGroqApiKey,
  resolveOpenAiChatEndpoint,
} from '../server/energyConsultant.js';

export default function handler(_req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const smtpConfigured = Boolean(process.env.SMTP_USER?.trim() && isRealSecret(process.env.SMTP_PASS));
  const resendConfigured = isRealSecret(process.env.RESEND_API_KEY);
  const emailConfigured = smtpConfigured || resendConfigured;
  const emailProvider = smtpConfigured ? 'smtp' : resendConfigured ? 'resend' : 'none';

  const aiMonitor = getEnergyConsultantMonitorSnapshot();
  const aiConfigured = Boolean(
    resolveGeminiApiKey() ||
      resolveGroqApiKey() ||
      (resolveOpenAiChatEndpoint(process.env.AI_CONSULTANT_API_URL) &&
        isRealSecret(process.env.AI_CONSULTANT_API_KEY) &&
        process.env.AI_CONSULTANT_MODEL?.trim())
  );

  res.status(200).json({
    ok: true,
    service: 'rawafid-erp',
    vercelEnv: process.env.VERCEL_ENV || 'local',
    freeImageGeneration: true,
    ragConsultantReady: true,
    aiConfigured,
    emailConfigured,
    emailProvider,
    aiMonitor,
  });
}
