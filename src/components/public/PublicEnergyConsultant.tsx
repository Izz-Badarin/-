import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowUpLeft,
  BatteryCharging,
  Bot,
  CheckCircle2,
  Compass,
  Cpu,
  FileText,
  Languages,
  Loader2,
  MessageCircle,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Sun,
} from 'lucide-react';
import { PublicShowcaseSnapshot } from '../../types';
import {
  buildRagConsultation,
  type EnergyConsultantResponse,
} from '../../utils/solarKnowledgeEngine';
import {
  getOrCreateAiClientSessionId,
  recordAiLog,
  recordAiUsageLog,
} from '../../services/aiUsageLogService';
import {
  fetchPublishedSolarKnowledgeBase,
  getDefaultSolarKnowledgeArticles,
  searchSolarKnowledgeBaseArticles,
} from '../../services/solarKnowledgeBaseService';

interface PublicEnergyConsultantProps {
  snapshot: PublicShowcaseSnapshot;
  sectionTitle?: string;
  sectionSubtitle?: string;
  onAddConsultationToInquiry: (title: string, items: string[]) => void;
  onSendConsultationWhatsApp: (messageBody: string) => void;
  onJumpToCatalog?: () => void;
}

const SAMPLE_QUESTIONS: Array<{ label: string; question: string; lang: 'ar' | 'en' }> = [
  {
    label: 'ألواح جينكو 720W لمشروع 100kW + Deye',
    question: 'ما هو عدد ألواح جينكو 720 واط المطلوبة لمشروع قدرته 100 كيلوواط مع انفيرتر Deye؟',
    lang: 'ar',
  },
  {
    label: 'بطاريات لمنزل يستهلك 40 kWh يومياً',
    question: 'ما سعة البطاريات المناسبة لمنزل يستهلك 40 كيلوواط ساعة يومياً؟',
    lang: 'ar',
  },
  {
    label: 'نظام هجين أم On-Grid أم أوف جريد؟',
    question: 'أيهما أنسب لمنزلي: نظام هجين مع بطاريات أم متصل بالشبكة On-Grid أم أوف جريد بدون شبكة؟',
    lang: 'ar',
  },
  {
    label: 'English: 30kW Commercial Jinko + Deye',
    question: 'How many Jinko 720W panels and what Deye inverter are recommended for a 30kW commercial system?',
    lang: 'en',
  },
];

export const PublicEnergyConsultant: React.FC<PublicEnergyConsultantProps> = ({
  snapshot,
  sectionTitle,
  sectionSubtitle,
  onAddConsultationToInquiry,
  onSendConsultationWhatsApp,
  onJumpToCatalog,
}) => {
  const [question, setQuestion] = useState('');
  const [language, setLanguage] = useState<'auto' | 'ar' | 'en'>('auto');
  const [systemPreference, setSystemPreference] = useState<'auto' | 'hybrid' | 'ongrid' | 'offgrid'>('auto');
  const [showAdvancedInput, setShowAdvancedInput] = useState(false);
  const [monthlyKwh, setMonthlyKwh] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<EnergyConsultantResponse | null>(null);
  const [quoteAddedToast, setQuoteAddedToast] = useState(false);

  const submitQuestion = async (overrideQuestion?: string, overrideLang?: 'auto' | 'ar' | 'en') => {
    const qText = (overrideQuestion ?? question).trim();
    if (qText.length < 3) {
      setErrorMsg('يرجى كتابة سؤالك الهندسي أولاً (مثال: كم لوح جينكو 720 واط لمشروع 50 كيلوواط؟).');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setQuoteAddedToast(false);

    const compactSnapshot = {
      company: snapshot.company,
      siteConfig: {
        whatsappNumber: snapshot.siteConfig?.whatsappNumber,
        aiKnowledgeNotes: snapshot.siteConfig?.aiKnowledgeNotes,
        faqs: snapshot.siteConfig?.faqs?.slice(0, 12),
      },
      products: snapshot.products.slice(0, 80).map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
        brand: p.brand,
        model: p.model,
        specs: p.specs,
        unit: p.unit,
        stockStatus: p.stockStatus,
      })),
      solarSystems: snapshot.solarSystems.slice(0, 25),
    };

    const parsedBill = Number(monthlyKwh);
    const clientSessionId = getOrCreateAiClientSessionId();
    const reqStartedAt = Date.now();
    const kbPool = await fetchPublishedSolarKnowledgeBase().catch(() =>
      getDefaultSolarKnowledgeArticles()
    );
    const matchedKbArticles = searchSolarKnowledgeBaseArticles(qText, kbPool, 3).map((a) => ({
      id: a.id,
      category: a.category,
      title: a.title,
      content: a.content,
      keywords: a.keywords,
    }));

    const requestPayload = {
      question: qText,
      language: overrideLang ?? language,
      systemPreference,
      electricityBillKwh: Number.isFinite(parsedBill) && parsedBill > 0 ? parsedBill : undefined,
      catalogSnapshot: compactSnapshot,
      kbArticles: matchedKbArticles,
      clientSessionId,
      mode: 'chat' as const,
    };

    try {
      const resp = await fetch('/api/ai/energy-consultant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestPayload),
      });

      const contentType = resp.headers.get('content-type') || '';
      const data = contentType.includes('application/json') ? await resp.json().catch(() => null) : null;
      const elapsedMs = Number(data?.responseTimeMs) || Date.now() - reqStartedAt;

      if (!resp.ok) {
        const localRag = buildRagConsultation(requestPayload);
        const fallbackRes: EnergyConsultantResponse =
          data?.fallbackResponse && typeof data.fallbackResponse?.summary === 'string'
            ? (data.fallbackResponse as EnergyConsultantResponse)
            : localRag.smartKbHit && localRag.smartKbResponse
              ? localRag.smartKbResponse
              : {
                  ...localRag.result,
                  aiNotice:
                    localRag.result.language === 'ar'
                      ? 'تم التحليل مباشرة عبر قاعدة المعرفة الهندسية للروافد.'
                      : 'Analyzed via Al-Rawafid Engineering Knowledge Base.',
                };
        setResult(fallbackRes);
        const isRateLimit = resp.status === 429 || data?.status === 'rate_limited';
        void recordAiUsageLog({
          requestCount: Number(data?.usageMeta?.requestCountInHour) || 1,
          charCount: qText.length,
          status: isRateLimit ? 'rate_limited' : 'fallback',
          provider: 'local-knowledge-engine',
          mode: 'chat',
          errorReason: isRateLimit ? 'rate_limit_fallback' : `http_${resp.status}_fallback`,
          userLabel: clientSessionId,
        });
        void recordAiLog({
          provider: isRateLimit ? 'guard' : 'local',
          status: isRateLimit ? 'rate_limited' : 'fallback',
          error: isRateLimit ? 'rate_limited' : `http_${resp.status}`,
          responseTime: elapsedMs,
          userId: clientSessionId,
        });
        return;
      }

      if (resp.ok && data?.ok) {
        const resObj = data as EnergyConsultantResponse;
        setResult(resObj);

        const logProvider = resObj.cacheHit
          ? 'cache'
          : resObj.providerId === 'gemini-free-tier'
            ? 'gemini'
            : resObj.providerId === 'groq'
              ? 'groq'
              : 'local';
        const logStatus = resObj.cacheHit
          ? 'cache_hit'
          : resObj.fallbackUsed
            ? 'fallback'
            : 'success';

        void recordAiUsageLog({
          requestCount: Number(resObj.usageMeta?.requestCountInHour) || 1,
          charCount: qText.length,
          status: resObj.providerId === 'local-knowledge-engine' ? 'fallback' : 'success',
          provider: resObj.cacheHit ? 'cache' : resObj.providerId,
          mode: 'chat',
          errorReason: resObj.fallbackErrorCode,
          userLabel: clientSessionId,
        });
        void recordAiLog({
          provider: logProvider,
          status: logStatus,
          error: resObj.fallbackErrorCode || '',
          responseTime: elapsedMs,
          userId: clientSessionId,
          skipServerMirror: true,
        });
        return;
      }

      const localRag = buildRagConsultation(requestPayload);
      setResult(
        localRag.smartKbHit && localRag.smartKbResponse
          ? localRag.smartKbResponse
          : {
              ...localRag.result,
              aiNotice:
                localRag.result.language === 'ar'
                  ? 'تم التحليل مباشرة عبر قاعدة بيانات المنتجات والمعرفة الهندسية للروافد.'
                  : 'Analyzed directly via Al-Rawafid’s product catalog & engineering knowledge base.',
            }
      );
      void recordAiLog({
        provider: 'local',
        status: 'fallback',
        error: 'incomplete_payload',
        responseTime: elapsedMs,
        userId: clientSessionId,
      });
    } catch {
      const elapsedMs = Date.now() - reqStartedAt;
      const localRag = buildRagConsultation(requestPayload);
      setResult(
        localRag.smartKbHit && localRag.smartKbResponse
          ? localRag.smartKbResponse
          : {
              ...localRag.result,
              aiNotice:
                localRag.result.language === 'ar'
                  ? 'تم التحليل مباشرة عبر قاعدة بيانات المنتجات والمعرفة الهندسية للروافد.'
                  : 'Analyzed directly via Al-Rawafid’s local product catalog & engineering knowledge base.',
            }
      );
      void recordAiLog({
        provider: 'local',
        status: 'fallback',
        error: 'network_fallback',
        responseTime: elapsedMs,
        userId: clientSessionId,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSampleClick = (sample: (typeof SAMPLE_QUESTIONS)[number]) => {
    setQuestion(sample.question);
    setLanguage(sample.lang);
    void submitQuestion(sample.question, sample.lang);
  };

  const handleConvertToQuote = () => {
    if (!result) return;
    const items = [
      ...result.quoteDraft.summaryItems,
      `السؤال المرجعي: ${question.trim().slice(0, 140)}`,
    ];
    onAddConsultationToInquiry(
      `استشارة مهندس الطاقة الذكي (${result.quoteDraft.estimatedKw} kW)`,
      items
    );
    setQuoteAddedToast(true);
    window.setTimeout(() => setQuoteAddedToast(false), 4000);
  };

  const handleWhatsAppConsultation = () => {
    if (!result) return;
    const lines = [
      `السلام عليكم، أود تحويل الاستشارة الهندسية التالية من "${sectionTitle || 'مهندس الطاقة الذكي'}" إلى دراسة فنية وعرض سعر:`,
      `السؤال: ${question.trim()}`,
      '--- التقدير المبدئي ---',
      ...result.quoteDraft.summaryItems,
      `ملخص التوصية: ${result.summary}`,
    ].join('\n');
    onSendConsultationWhatsApp(lines);
  };

  const isResultEn = result?.language === 'en';

  return (
    <section
      id="ai-energy-consultant"
      aria-labelledby="ai-consultant-heading"
      className="rounded-3xl bg-white dark:bg-slate-900/90 border border-[#cbd5e1] dark:border-slate-800 shadow-[0_10px_32px_-12px_rgba(6,41,78,0.12)] dark:shadow-none overflow-hidden"
    >
      {/* Top Engineering Header Band */}
      <div className="bg-gradient-to-l from-[#06294e] via-[#0a3666] to-[#06294e] dark:from-slate-950 dark:via-[#06294e]/90 dark:to-slate-950 px-5 sm:px-8 py-6 border-b border-[#06294e]/20 dark:border-slate-800 text-white">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <div className="inline-flex items-center gap-2 text-xs font-black text-[#ffb07a] dark:text-[#ff944d]">
              <Bot className="w-4 h-4 shrink-0 text-[#f37021]" />
              <span>خدمة استشارية هندسية مجانية ومفتوحة لجميع الزوار</span>
            </div>
            <h2 id="ai-consultant-heading" className="text-2xl sm:text-3xl font-black text-white leading-tight">
              {sectionTitle || 'استشر مهندس الطاقة الذكي'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
              {sectionSubtitle ||
                'اسأل باللغة العربية أو الإنجليزية عن أنظمة الطاقة الشمسية، بطاريات LiFePO4، أجهزة Deye، ألواح Jinko، أو احسب عدد الألواح وحجم البطاريات المناسبة لاستهلاكك فوراً.'}
            </p>
          </div>

          {/* Language & System Preference Controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 bg-white/10 border border-white/20 rounded-xl p-1 text-xs">
              <Languages className="w-3.5 h-3.5 text-[#ffb07a] mx-1.5 shrink-0" />
              {(
                [
                  { id: 'auto', label: 'تلقائي' },
                  { id: 'ar', label: 'عربي' },
                  { id: 'en', label: 'English' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLanguage(opt.id)}
                  className={`px-2.5 py-1 rounded-lg font-bold transition whitespace-nowrap ${
                    language === opt.id
                      ? 'bg-[#f37021] text-white shadow-xs'
                      : 'text-slate-200 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Main Interactive Body */}
      <div className="p-5 sm:p-8 space-y-6">
        {/* Quick Sample Prompt Buttons */}
        <div className="space-y-2">
          <div className="text-xs font-bold text-[#06294e] dark:text-slate-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#f37021]" />
            <span>أمثلة استشارات شائعة (اضغط للتجربة الفورية):</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {SAMPLE_QUESTIONS.map((sample) => (
              <button
                key={sample.label}
                type="button"
                disabled={loading}
                onClick={() => handleSampleClick(sample)}
                className="px-3 py-2 rounded-xl bg-[#f7f9fc] dark:bg-slate-950 hover:bg-[#eaeff5] dark:hover:bg-slate-800 border border-[#cbd5e1] dark:border-slate-800 hover:border-[#f37021]/60 text-[#0b1c33] dark:text-slate-200 text-xs font-bold transition text-right"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>

        {/* Question Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuestion();
          }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <label htmlFor="ai-consultant-input" className="block text-xs sm:text-sm font-black text-[#06294e] dark:text-white">
              اكتب سؤالك الهندسي أو مواصفات مشروعك مباشرة:
            </label>
            <textarea
              id="ai-consultant-input"
              rows={3}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="مثال: ما هو عدد ألواح جينكو 720 واط المطلوبة لمشروع قدرته 100 كيلوواط مع انفيرتر Deye؟ أو: ما سعة البطاريات المناسبة لمنزل يستهلك 40 كيلوواط ساعة يومياً؟"
              className="w-full rounded-2xl bg-[#f7f9fc] dark:bg-slate-950 border border-[#cbd5e1] dark:border-slate-800 px-4 py-3 text-sm text-[#0b1c33] dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#06294e] dark:focus:border-[#f37021] leading-relaxed"
            />
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-400">نوع المنظومة المفضل:</span>
              <div className="inline-flex flex-wrap items-center gap-1 bg-[#f7f9fc] dark:bg-slate-950 border border-[#cbd5e1] dark:border-slate-800 rounded-xl p-1 text-xs">
                {(
                  [
                    { id: 'auto', label: 'تلقائي' },
                    { id: 'hybrid', label: 'هجين (Hybrid)' },
                    { id: 'ongrid', label: 'متصل بالشبكة' },
                    { id: 'offgrid', label: 'أوف جريد (بدون شبكة)' },
                  ] as const
                ).map((modeOpt) => (
                  <button
                    key={modeOpt.id}
                    type="button"
                    onClick={() => setSystemPreference(modeOpt.id)}
                    className={`px-2.5 py-1.5 rounded-lg font-bold transition whitespace-nowrap ${
                      systemPreference === modeOpt.id
                        ? 'bg-[#06294e] text-white dark:bg-[#f37021]'
                        : 'text-slate-700 dark:text-slate-300 hover:text-[#06294e] dark:hover:text-white'
                    }`}
                  >
                    {modeOpt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowAdvancedInput((v) => !v)}
                className="px-3 py-1.5 rounded-xl bg-[#f7f9fc] dark:bg-slate-950 border border-[#cbd5e1] dark:border-slate-800 text-xs font-bold text-[#06294e] dark:text-slate-300 hover:border-[#06294e]/40 flex items-center gap-1.5 transition whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5 text-[#f37021]" />
                <span>{showAdvancedInput ? 'إخفاء بيانات الفاتورة' : '+ استهلاك الفاتورة الشهرية'}</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="px-6 py-3 rounded-xl bg-[#f37021] hover:bg-[#d95d14] disabled:opacity-60 text-white text-sm font-black flex items-center justify-center gap-2 transition whitespace-nowrap shadow-sm shrink-0"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>جاري التحليل الهندسي...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4 shrink-0" />
                  <span>الحصول على الاستشارة الذكية</span>
                </>
              )}
            </button>
          </div>

          {showAdvancedInput && (
            <div className="bg-[#f7f9fc] dark:bg-slate-950/70 border border-[#cbd5e1] dark:border-slate-800 rounded-2xl p-4 grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
              <div>
                <label
                  htmlFor="ai-bill-kwh"
                  className="block text-xs font-bold text-[#06294e] dark:text-slate-200 mb-1"
                >
                  متوسط الاستهلاك الشهري في فاتورة الكهرباء (كيلوواط ساعة / شهر — اختياري)
                </label>
                <input
                  id="ai-bill-kwh"
                  type="number"
                  min={0}
                  max={100000}
                  value={monthlyKwh}
                  onChange={(e) => setMonthlyKwh(e.target.value)}
                  placeholder="مثال: 1200"
                  dir="ltr"
                  className="w-full rounded-xl bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-700 px-3.5 py-2 text-sm text-[#0b1c33] dark:text-white font-mono tabular-nums focus:outline-none focus:border-[#06294e] dark:focus:border-[#f37021]"
                />
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                يمكنك إدخال استهلاك الفاتورة الشهرية لتقدير سعة المنظومة والبطاريات تلقائياً (جاهز للتكامل مع تحليل الفواتير والكتالوجات الفنية PDF).
              </div>
            </div>
          )}
        </form>

        {/* Error Display */}
        {errorMsg && (
          <div className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/35 text-rose-700 dark:text-rose-200 text-xs sm:text-sm font-bold flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Structured AI Consultation Output */}
        {result && (
          <div
            dir={isResultEn ? 'ltr' : 'rtl'}
            className="rounded-2xl bg-[#f7f9fc] dark:bg-slate-950/80 border border-[#cbd5e1] dark:border-slate-800 p-5 sm:p-6 space-y-6"
          >
            {/* Response Header & Provider Tag */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#cbd5e1] dark:border-slate-800 pb-3.5">
              <div className="flex items-center gap-2 text-sm sm:text-base font-black text-[#06294e] dark:text-white">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  {isResultEn
                    ? 'Preliminary Engineering Consultation'
                    : 'نتيجة الاستشارة الهندسية الأولية'}
                </span>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-700 text-[#06294e] dark:text-[#ff944d]">
                {result.providerLabel}
              </span>
            </div>

            {result.aiNotice && (
              <div className="text-xs text-slate-600 dark:text-slate-400 bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-800 rounded-xl px-3.5 py-2">
                {result.aiNotice}
              </div>
            )}

            {/* Direct Engineering Summary */}
            <div className="bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-800 rounded-xl p-4 sm:p-5 text-sm sm:text-base font-bold text-[#06294e] dark:text-slate-100 leading-relaxed">
              {result.summary}
            </div>

            {/* 4 Key Calculated Engineering Figures */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-800 rounded-xl p-3.5 space-y-1">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-semibold">
                  <Compass className="w-3.5 h-3.5 text-[#f37021] shrink-0" />
                  <span>{isResultEn ? 'Estimated Capacity' : 'القدرة التقديرية'}</span>
                </div>
                <div className="text-lg font-black text-[#06294e] dark:text-white font-mono tabular-nums">
                  {result.quoteDraft.estimatedKw} kW
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-800 rounded-xl p-3.5 space-y-1">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-semibold">
                  <Sun className="w-3.5 h-3.5 text-[#f37021] shrink-0" />
                  <span>{isResultEn ? 'Solar Panels' : 'الألواح المقترحة'}</span>
                </div>
                <div className="text-lg font-black text-[#06294e] dark:text-white font-mono tabular-nums">
                  {result.quoteDraft.estimatedPanelsCount} × {result.quoteDraft.panelModelLabel}
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-800 rounded-xl p-3.5 space-y-1">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-semibold">
                  <Cpu className="w-3.5 h-3.5 text-[#f37021] shrink-0" />
                  <span>{isResultEn ? 'Inverter Choice' : 'الانفرتر المناسب'}</span>
                </div>
                <div className="text-xs sm:text-sm font-black text-[#06294e] dark:text-white leading-snug">
                  {result.quoteDraft.recommendedInverter}
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-800 rounded-xl p-3.5 space-y-1">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-semibold">
                  <BatteryCharging className="w-3.5 h-3.5 text-[#f37021] shrink-0" />
                  <span>{isResultEn ? 'LiFePO4 Storage' : 'سعة التخزين المقترحة'}</span>
                </div>
                <div className="text-lg font-black text-[#d95d14] dark:text-[#ff944d] font-mono tabular-nums">
                  {result.quoteDraft.estimatedBatteryKwh > 0
                    ? `${result.quoteDraft.estimatedBatteryKwh} kWh`
                    : isResultEn
                      ? 'On-Grid (0 kWh)'
                      : 'أون-جريد (بدون بطاريات)'}
                </div>
              </div>
            </div>

            {/* Organized Recommendation Sections */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {result.sections.map((sec, sIdx) => (
                <article
                  key={`${sec.title}-${sIdx}`}
                  className="bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-3"
                >
                  <h3 className="text-sm font-black text-[#06294e] dark:text-[#ff944d]">
                    {sec.title}
                  </h3>
                  <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {sec.bullets.map((b, bIdx) => (
                      <li key={bIdx} className="flex items-start gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#f37021] mt-1.5 shrink-0" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>

            {/* Matched Company Products / Systems from Database */}
            {result.matchedItems.length > 0 && (
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs sm:text-sm font-black text-[#06294e] dark:text-white">
                    {isResultEn
                      ? 'Relevant Equipment & Systems from Al-Rawafid Catalog'
                      : 'معدات ومنظومات مطابقة من كتالوج شركة الروافد'}
                  </h3>
                  {onJumpToCatalog && (
                    <button
                      type="button"
                      onClick={onJumpToCatalog}
                      className="text-xs font-bold text-[#d95d14] dark:text-[#ff944d] hover:underline flex items-center gap-1"
                    >
                      <span>{isResultEn ? 'Browse Catalog' : 'عرض الكتالوج الكامل'}</span>
                      <ArrowUpLeft className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {result.matchedItems.map((item) => (
                    <div
                      key={`${item.kind}-${item.id}`}
                      className="bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-800 rounded-xl p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#d95d14] dark:text-[#ff944d]">
                          {item.kind === 'product'
                            ? isResultEn
                              ? 'Catalog Product'
                              : 'منتج بالمستودع'
                            : item.kind === 'system'
                              ? isResultEn
                                ? 'Solar Package'
                                : 'منظومة معتمدة'
                              : item.kind === 'service'
                                ? isResultEn
                                  ? 'Company Service'
                                  : 'خدمة معتمدة'
                                : item.kind === 'project'
                                  ? isResultEn
                                    ? 'Reference Project'
                                    : 'مشروع منفذ'
                                  : isResultEn
                                    ? 'Technical FAQ'
                                    : 'مرجع فني'}
                        </span>
                        {item.badge && (
                          <span className="text-[11px] font-bold font-mono text-[#06294e] dark:text-slate-300 bg-[#f7f9fc] dark:bg-slate-800 border border-[#cbd5e1] dark:border-slate-700 px-2 py-0.5 rounded-md">
                            {item.badge}
                          </span>
                        )}
                      </div>
                      <div className="text-xs sm:text-sm font-bold text-[#0b1c33] dark:text-white leading-snug">
                        {item.title}
                      </div>
                      {item.subtitle && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                          {item.subtitle}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Convert to Quote / Consultation Action Bar */}
            {quoteAddedToast && (
              <div className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {isResultEn
                    ? 'Consultation draft added to your quotation inquiry list.'
                    : 'تم تحويل تفاصيل الاستشارة إلى قائمة طلب عرض السعر بنجاح.'}
                </span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleConvertToQuote}
                className="flex-1 py-3 px-4 rounded-xl bg-[#06294e] hover:bg-[#0a3869] dark:bg-[#f37021] dark:hover:bg-[#d95d14] text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>
                  {isResultEn
                    ? 'Convert Consultation to Quotation Request'
                    : 'تحويل الاستشارة إلى طلب عرض سعر'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleWhatsAppConsultation}
                className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>
                  {isResultEn
                    ? 'Request Engineering Review via WhatsApp'
                    : 'طلب استشارة هندسية واعتماد عبر واتساب'}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Mandatory Advisory Disclaimer */}
        <div className="rounded-2xl bg-amber-50/90 dark:bg-amber-500/10 border border-amber-300/80 dark:border-amber-500/30 px-4 py-3.5 flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-200 leading-relaxed">
          <ShieldAlert className="w-4 h-4 text-[#d95d14] dark:text-amber-400 shrink-0 mt-0.5" />
          <p className="font-semibold">
            {isResultEn
              ? result?.disclaimer
              : 'الاستشارات المقدمة هي معلومات أولية لأغراض إرشادية، أما التصميم النهائي والاعتماد الهندسي للمشاريع فيتم من خلال الدراسة الفنية والتنفيذية المعتمدة من الشركة.'}
          </p>
        </div>
      </div>
    </section>
  );
};
