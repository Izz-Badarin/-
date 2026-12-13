import process from 'node:process';
import {
  getEnergyConsultantMonitorSnapshot,
  isRealSecret,
  resolveGeminiApiKey,
  resolveGroqApiKey,
  resolveOpenAiChatEndpoint,
  verifyConfiguredGeminiModels,
} from '../server/energyConsultant.js';
import { getRateLimiterBackendMode } from '../server/rateLimiter.js';

function shouldVerifyModels(req: any): boolean {
  const qVal = req?.query?.verifyModels ?? req?.query?.verify;
  if (qVal === '1' || qVal === 'true') return true;
  if (typeof req?.url === 'string') {
    return /[?&](verifyModels|verify)=(1|true)\b/i.test(req.url);
  }
  return false;
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const smtpConfigured = Boolean(process.env.SMTP_USER?.trim() && isRealSecret(process.env.SMTP_PASS));
  const resendConfigured = isRealSecret(process.env.RESEND_API_KEY);
  const emailConfigured = smtpConfigured || resendConfigured;
  const emailProvider = smtpConfigured ? 'smtp' : resendConfigured ? 'resend' : 'none';

  const modelVerification = shouldVerifyModels(req)
    ? await verifyConfiguredGeminiModels({ forceRefresh: true })
    : undefined;

  const rawMonitor = getEnergyConsultantMonitorSnapshot();
  const aiMonitor = {
    startedAtIso: rawMonitor.startedAtIso,
    totalRequests: rawMonitor.totalRequests,
    geminiSuccessCount: rawMonitor.geminiSuccessCount,
    groqSuccessCount: rawMonitor.groqSuccessCount,
    cacheHitCount: rawMonitor.cacheHitCount,
    fallbackCount: rawMonitor.fallbackCount,
    guardBlockedCount: rawMonitor.guardBlockedCount,
    cacheEntries: rawMonitor.cacheEntries,
    fallbackEnabled: rawMonitor.fallbackEnabled,
    cacheEnabled: rawMonitor.cacheEnabled,
    keyLoaded: rawMonitor.keyLoaded,
    groqKeyLoaded: rawMonitor.groqKeyLoaded,
    configuredProvider: rawMonitor.configuredProvider,
    plannedModels: rawMonitor.plannedModels,
    modelVerification: modelVerification ?? rawMonitor.modelVerification,
    errorsByCategory: rawMonitor.errorsByCategory,
    lastError: rawMonitor.lastError
      ? {
          timestampIso: rawMonitor.lastError.timestampIso,
          category: rawMonitor.lastError.category,
          httpStatus: rawMonitor.lastError.httpStatus,
          model: rawMonitor.lastError.model,
        }
      : null,
  };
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
    rateLimiterBackend: getRateLimiterBackendMode(),
    aiMonitor,
  });
}
