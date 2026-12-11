import React, { useEffect, useMemo, useState } from 'react';
import {
  DailyGoal,
  DailyGoalCategory,
  DailyGoalRole,
} from '../types';
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Plus,
  Target,
  Trash2,
  Trophy,
  Users,
  Wrench,
  TrendingUp,
  X,
} from 'lucide-react';

interface DailyGoalsTrackerProps {
  goals: DailyGoal[];
  suggestedAssignees?: string[];
  onAddGoal: (goal: Omit<DailyGoal, 'id'>) => void;
  onToggleGoalStatus: (id: string) => void;
  onDeleteGoal: (id: string) => void;
}

const ROLE_LABELS: Record<DailyGoalRole, string> = {
  technician: 'الفنيون',
  sales: 'فريق المبيعات',
  all: 'الفريق المشترك',
};

const CATEGORY_OPTIONS: Array<{
  id: DailyGoalCategory;
  labelAr: string;
  labelEn: string;
  defaultRole: DailyGoalRole;
  defaultUnit: string;
}> = [
  { id: 'sales_target', labelAr: 'المبيعات', labelEn: 'Sales', defaultRole: 'sales', defaultUnit: '₪' },
  { id: 'maintenance', labelAr: 'الصيانة', labelEn: 'Maintenance', defaultRole: 'technician', defaultUnit: 'زيارة' },
  { id: 'installation', labelAr: 'التركيب الميداني', labelEn: 'Installation', defaultRole: 'technician', defaultUnit: 'لوح' },
  { id: 'collection', labelAr: 'تحصيل الدفعات', labelEn: 'Collection', defaultRole: 'sales', defaultUnit: '₪' },
  { id: 'follow_up', labelAr: 'متابعة العملاء', labelEn: 'Follow-up', defaultRole: 'sales', defaultUnit: 'عملاء' },
];

const CATEGORY_LABELS: Record<DailyGoalCategory, string> = {
  installation: 'تركيب ميداني',
  maintenance: 'صيانة وفحص',
  sales_target: 'المبيعات',
  collection: 'تحصيل دفعات',
  follow_up: 'متابعة عملاء',
};

function addDaysIso(baseIso: string, offsetDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + offsetDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const DailyGoalsTracker: React.FC<DailyGoalsTrackerProps> = ({
  goals,
  suggestedAssignees = [],
  onAddGoal,
  onToggleGoalStatus,
  onDeleteGoal,
}) => {
  const todayIso = getLocalTodayIso();
  const [roleFilter, setRoleFilter] = useState<'all' | 'technician' | 'sales'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'achieved'>('all');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [assigneeName, setAssigneeName] = useState('');
  const [teamRole, setTeamRole] = useState<DailyGoalRole>('sales');
  const [category, setCategory] = useState<DailyGoalCategory>('sales_target');
  const [targetValue, setTargetValue] = useState('');
  const [unitLabel, setUnitLabel] = useState('₪');
  const [dueDate, setDueDate] = useState(todayIso);
  const [deadline, setDeadline] = useState('16:30');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!isCreateModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsCreateModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCreateModalOpen]);

  const getGoalDueDate = (goal: DailyGoal): string => (goal.dueDate || goal.date || '').slice(0, 10);

  const isGoalOverdue = (goal: DailyGoal): boolean => {
    if (goal.status === 'achieved') return false;
    const effDue = getGoalDueDate(goal);
    return Boolean(effDue) && effDue < todayIso;
  };

  const roleFilteredGoals = useMemo(() => {
    if (roleFilter === 'all') return goals;
    return goals.filter((g) => g.teamRole === roleFilter || g.teamRole === 'all');
  }, [goals, roleFilter]);

  const visibleGoals = useMemo(() => {
    const list =
      statusFilter === 'all'
        ? roleFilteredGoals
        : roleFilteredGoals.filter((g) => g.status === statusFilter);
    return [...list].sort((a, b) => {
      if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
      const aOverdue = a.status !== 'achieved' && getGoalDueDate(a) < todayIso;
      const bOverdue = b.status !== 'achieved' && getGoalDueDate(b) < todayIso;
      if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;
      const aDue = getGoalDueDate(a);
      const bDue = getGoalDueDate(b);
      if (aDue !== bDue) return aDue.localeCompare(bDue);
      return (a.deadline || '23:59').localeCompare(b.deadline || '23:59');
    });
  }, [roleFilteredGoals, statusFilter, todayIso]);

  // Current-day statistics for Circular Progress Indicator
  const todayGoals = useMemo(
    () => goals.filter((g) => g.date === todayIso || getGoalDueDate(g) === todayIso),
    [goals, todayIso]
  );
  const todayTotal = todayGoals.length;
  const todayAchieved = todayGoals.filter((g) => g.status === 'achieved').length;
  const todayPending = todayTotal - todayAchieved;
  const todayCompletionPct = todayTotal > 0 ? Math.round((todayAchieved / todayTotal) * 100) : 0;

  const todayTechGoals = todayGoals.filter((g) => g.teamRole === 'technician' || g.teamRole === 'all');
  const todayTechAchieved = todayTechGoals.filter((g) => g.status === 'achieved').length;
  const todayTechPct = todayTechGoals.length > 0 ? Math.round((todayTechAchieved / todayTechGoals.length) * 100) : 0;

  const todaySalesGoals = todayGoals.filter((g) => g.teamRole === 'sales' || g.teamRole === 'all');
  const todaySalesAchieved = todaySalesGoals.filter((g) => g.status === 'achieved').length;
  const todaySalesPct = todaySalesGoals.length > 0 ? Math.round((todaySalesAchieved / todaySalesGoals.length) * 100) : 0;

  // Overall list counts for filter tabs
  const totalCount = goals.length;
  const achievedCount = goals.filter((g) => g.status === 'achieved').length;
  const pendingCount = goals.filter((g) => g.status === 'pending').length;
  const overdueCount = goals.filter((g) => isGoalOverdue(g)).length;
  const techCount = goals.filter((g) => g.teamRole === 'technician' || g.teamRole === 'all').length;
  const salesCount = goals.filter((g) => g.teamRole === 'sales' || g.teamRole === 'all').length;

  // SVG Circular Progress Ring geometry
  const ringRadius = 44;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCircumference * (1 - todayCompletionPct / 100);

  const openModal = () => {
    setDueDate(todayIso);
    setDeadline('16:30');
    setIsCreateModalOpen(true);
  };

  const handleCategorySelect = (catId: DailyGoalCategory) => {
    setCategory(catId);
    const meta = CATEGORY_OPTIONS.find((c) => c.id === catId);
    if (meta) {
      setTeamRole(meta.defaultRole);
      setUnitLabel(meta.defaultUnit);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedAssignee =
      assigneeName.trim() || (teamRole === 'sales' ? 'فريق المبيعات' : 'فريق التركيب الميداني');
    if (!trimmedTitle) return;

    const parsedTarget = Number(targetValue);
    const resolvedDue = dueDate || todayIso;
    onAddGoal({
      date: todayIso,
      dueDate: resolvedDue,
      deadline: deadline.trim() || undefined,
      title: trimmedTitle,
      assigneeName: trimmedAssignee,
      teamRole,
      category,
      targetValue:
        targetValue !== '' && Number.isFinite(parsedTarget) && parsedTarget > 0 ? parsedTarget : undefined,
      unitLabel: targetValue !== '' && unitLabel.trim() ? unitLabel.trim() : undefined,
      status: 'pending',
      notes: notes.trim() || undefined,
    });

    setTitle('');
    setAssigneeName('');
    setTargetValue('');
    setNotes('');
    setDueDate(todayIso);
    setDeadline('16:30');
    setIsCreateModalOpen(false);
  };

  return (
    <section className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-400 shrink-0">
            <Target className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-black text-white">
              متتبع المهام اليومية وأهداف المبيعات
            </h3>
            <p className="text-xs text-slate-400">
              تحفيز الفنيين وفريق المبيعات · تاريخ اليوم{' '}
              <span className="font-mono tabular-nums text-slate-300">{todayIso}</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openModal}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-current font-bold text-xs shadow-lg shadow-amber-500/15 transition flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          إضافة هدف يومي جديد
        </button>
      </div>

      {/* Current Day Circular Progress + Team Achievement Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center border-b border-slate-800 pb-5">
        {/* Circular Progress Indicator */}
        <div className="lg:col-span-5 flex items-center gap-5">
          <div
            className="relative w-28 h-28 shrink-0 flex items-center justify-center"
            role="progressbar"
            aria-valuenow={todayCompletionPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="نسبة إنجاز أهداف اليوم الحالي"
          >
            <svg viewBox="0 0 108 108" className="w-full h-full -rotate-90">
              <circle
                cx="54"
                cy="54"
                r={ringRadius}
                fill="none"
                stroke="#1e293b"
                strokeWidth="10"
              />
              <circle
                cx="54"
                cy="54"
                r={ringRadius}
                fill="none"
                stroke={todayCompletionPct >= 75 ? '#10b981' : '#f59e0b'}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringDashOffset}
                className="transition-all duration-500 ease-out"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span
                className={`text-xl font-black font-mono tabular-nums leading-none ${
                  todayCompletionPct >= 75 ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {todayCompletionPct}%
              </span>
              <span className="text-[10px] text-slate-400 font-semibold mt-1 tabular-nums">
                {todayAchieved} / {todayTotal} اليوم
              </span>
            </div>
          </div>

          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold text-white">
              <Trophy
                className={`w-4 h-4 shrink-0 ${
                  todayCompletionPct === 100 && todayTotal > 0 ? 'text-emerald-400' : 'text-amber-400'
                }`}
              />
              <span>مؤشر إنجاز أهداف اليوم</span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed tabular-nums">
              {todayTotal === 0
                ? 'لم تُسجّل أهداف لتاريخ اليوم بعد — أضف هدفاً لتحفيز الفريق.'
                : todayAchieved === todayTotal
                ? `ممتاز! تم تحقيق جميع أهداف اليوم (${todayAchieved} من ${todayTotal}).`
                : `تم إنجاز ${todayAchieved} أهداف، ومتبقي ${todayPending} قيد المتابعة قبل نهاية اليوم.`}
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold tabular-nums pt-0.5">
              <span className="text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                منجز: {todayAchieved}
              </span>
              <span className="text-amber-400 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                معلق: {todayPending}
              </span>
              {overdueCount > 0 && (
                <span className="text-red-400 bg-red-500/15 border border-red-500/35 px-2 py-0.5 rounded-md font-bold">
                  منتهي الاستحقاق: {overdueCount}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Today's Bar Chart Comparison (Overall, Technicians, Sales) */}
        <div className="lg:col-span-7 space-y-3 lg:border-r lg:border-slate-800 lg:pr-5">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-semibold">إجمالي أهداف اليوم ({todayTotal})</span>
              <span className="font-mono font-bold text-white tabular-nums">
                {todayAchieved} من {todayTotal} ({todayCompletionPct}%)
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  todayCompletionPct >= 75 ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
                style={{ width: `${todayCompletionPct}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400 font-medium flex items-center gap-1">
                  <Wrench className="w-3.5 h-3.5 text-sky-400" />
                  إنجاز الفنيين اليوم
                </span>
                <span className="font-mono font-bold text-sky-400 tabular-nums">
                  {todayTechAchieved}/{todayTechGoals.length} ({todayTechPct}%)
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-sky-500 transition-all duration-500"
                  style={{ width: `${todayTechPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-400 font-medium flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                  إنجاز المبيعات اليوم
                </span>
                <span className="font-mono font-bold text-emerald-400 tabular-nums">
                  {todaySalesAchieved}/{todaySalesGoals.length} ({todaySalesPct}%)
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                  style={{ width: `${todaySalesPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 bg-slate-950/80 border border-slate-800 rounded-xl p-1 w-fit max-w-full overflow-x-auto">
          <button
            type="button"
            onClick={() => setRoleFilter('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 flex items-center gap-1.5 tabular-nums ${
              roleFilter === 'all'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            الكل ({totalCount})
          </button>
          <button
            type="button"
            onClick={() => setRoleFilter('technician')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 flex items-center gap-1.5 tabular-nums ${
              roleFilter === 'technician'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            الفنيون ({techCount})
          </button>
          <button
            type="button"
            onClick={() => setRoleFilter('sales')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 flex items-center gap-1.5 tabular-nums ${
              roleFilter === 'sales'
                ? 'bg-amber-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            المبيعات ({salesCount})
          </button>
        </div>

        <div className="flex items-center gap-1 bg-slate-950/80 border border-slate-800 rounded-xl p-1 w-fit">
          {(
            [
              { id: 'all', label: `جميع الحالات (${totalCount})` },
              { id: 'pending', label: `قيد الانتظار (${pendingCount})` },
              { id: 'achieved', label: `تم الإنجاز (${achievedCount})` },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition whitespace-nowrap shrink-0 tabular-nums ${
                statusFilter === st.id
                  ? 'bg-slate-800 text-white border border-slate-700'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      </div>

      {/* Goals List */}
      {visibleGoals.length === 0 ? (
        <div className="py-8 text-center border border-dashed border-slate-800 rounded-xl space-y-3">
          <p className="text-xs text-slate-400">
            لا توجد أهداف أو مهام يومية مطابقة للتصفية الحالية.
          </p>
          <button
            type="button"
            onClick={() => {
              if (goals.length === 0) {
                openModal();
              } else {
                setRoleFilter('all');
                setStatusFilter('all');
              }
            }}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-bold transition"
          >
            {goals.length === 0 ? 'إنشاء أول هدف يومي' : 'عرض جميع الأهداف'}
          </button>
        </div>
      ) : (
        <div className="space-y-2 border-t border-slate-800/80 pt-3">
          {visibleGoals.map((goal) => {
            const isAchieved = goal.status === 'achieved';
            const effectiveDueDate = getGoalDueDate(goal);
            const isOverdue = !isAchieved && Boolean(effectiveDueDate) && effectiveDueDate < todayIso;
            return (
              <div
                key={goal.id}
                className={`py-3 px-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                  isOverdue
                    ? 'bg-red-950/45 border-red-500/60 hover:bg-red-950/60 shadow-sm shadow-red-950/30'
                    : isAchieved
                    ? 'bg-slate-950/40 border-slate-800/80 hover:bg-slate-800/30'
                    : 'bg-slate-950/65 border-slate-800 hover:bg-slate-800/35'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onToggleGoalStatus(goal.id)}
                    aria-label={isAchieved ? 'تعيين كـ قيد الانتظار' : 'تعيين كـ تم الإنجاز'}
                    className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      isAchieved
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/25'
                        : isOverdue
                        ? 'bg-red-500/20 border-red-500/60 text-red-200 hover:bg-red-500/30'
                        : 'bg-slate-800/90 border-slate-700 text-amber-300 hover:border-amber-500/50 hover:bg-slate-800'
                    }`}
                  >
                    {isAchieved ? (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>تم الإنجاز</span>
                      </>
                    ) : (
                      <>
                        <Clock className="w-4 h-4" />
                        <span>{isOverdue ? 'متأخر عن الموعد' : 'قيد الانتظار'}</span>
                      </>
                    )}
                  </button>

                  <div className="min-w-0 space-y-1">
                    <p
                      className={`text-sm font-bold leading-snug ${
                        isAchieved
                          ? 'text-emerald-200 line-through decoration-emerald-500/60'
                          : isOverdue
                          ? 'text-red-300'
                          : 'text-white'
                      }`}
                    >
                      {goal.title}
                    </p>
                    <div
                      className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] ${
                        isOverdue ? 'text-red-200/85' : 'text-slate-400'
                      }`}
                    >
                      <span className={isOverdue ? 'text-red-200 font-semibold' : 'text-slate-300 font-medium'}>
                        {goal.assigneeName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{ROLE_LABELS[goal.teamRole]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{CATEGORY_LABELS[goal.category]}</span>
                      {goal.targetValue !== undefined && goal.targetValue > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono font-semibold text-amber-300 tabular-nums">
                            المستهدف: {goal.targetValue.toLocaleString()} {goal.unitLabel || ''}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-mono tabular-nums inline-flex items-center gap-1 px-2 py-0.5 rounded-md border ${
                          isOverdue
                            ? 'bg-red-500/20 border-red-500/50 text-red-200 font-black'
                            : 'bg-slate-900/80 border-slate-700/80 text-slate-300'
                        }`}
                      >
                        <CalendarClock className="w-3 h-3 shrink-0" />
                        تاريخ الاستحقاق: {effectiveDueDate}
                        {goal.deadline ? ` (${goal.deadline})` : ''}
                        {isOverdue ? ' · منتهي' : ''}
                      </span>
                    </div>
                    {goal.notes && (
                      <p className={`text-[11px] ${isOverdue ? 'text-red-200/80' : 'text-slate-400'}`}>
                        {goal.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 shrink-0">
                  <span
                    className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                      isAchieved
                        ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25'
                        : isOverdue
                        ? 'text-red-200 bg-red-600/30 border-red-500/60'
                        : 'text-amber-400 bg-amber-500/10 border-amber-500/25'
                    }`}
                  >
                    {isAchieved ? 'منجز' : isOverdue ? 'متأخر (Overdue)' : 'قيد المتابعة'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDeleteGoal(goal.id)}
                    title="حذف الهدف"
                    aria-label="حذف الهدف"
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Daily Goal Modal */}
      {isCreateModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsCreateModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-daily-goal-title"
        >
          <div
            className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-xl w-full shadow-2xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-400">
                  <Target className="w-5 h-5" />
                </div>
                <div>
                  <h4 id="create-daily-goal-title" className="text-base font-black text-white">
                    إنشاء هدف يومي أو مهمة جديدة
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    حدد العنوان، التصنيف، والموعد النهائي لتسهيل المتابعة اليومية
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                aria-label="إغلاق النافذة"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-200 font-bold mb-1.5">
                  عنوان الهدف أو المهمة *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="مثال: إغلاق صفقة منظومة 12kW أو صيانة عاكس Deye"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-slate-200 font-bold mb-1.5">
                  التصنيف (Category) *
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {CATEGORY_OPTIONS.map((opt) => {
                    const active = category === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleCategorySelect(opt.id)}
                        className={`px-3 py-2 rounded-xl border text-right transition flex items-center justify-between gap-2 ${
                          active
                            ? 'bg-amber-500 text-slate-950 border-amber-500 font-bold shadow-sm'
                            : 'bg-slate-950 border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white'
                        }`}
                      >
                        <span className="truncate">{opt.labelAr}</span>
                        <span
                          className={`text-[10px] font-mono shrink-0 ${
                            active ? 'opacity-80' : 'text-slate-400'
                          }`}
                        >
                          {opt.labelEn}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-slate-200 font-bold">تاريخ الاستحقاق (Due Date) *</label>
                    <div className="flex items-center gap-1.5 text-[10px]">
                      <button
                        type="button"
                        onClick={() => setDueDate(todayIso)}
                        className={`px-1.5 py-0.5 rounded font-semibold ${
                          dueDate === todayIso ? 'text-amber-400 underline' : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        اليوم
                      </button>
                      <button
                        type="button"
                        onClick={() => setDueDate(addDaysIso(todayIso, 1))}
                        className={`px-1.5 py-0.5 rounded font-semibold ${
                          dueDate === addDaysIso(todayIso, 1)
                            ? 'text-amber-400 underline'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        غداً
                      </button>
                    </div>
                  </div>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white font-mono tabular-nums focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-slate-200 font-bold">الساعة النهائية (اختياري)</label>
                    <div className="flex items-center gap-1.5 text-[10px] font-mono">
                      {['12:00', '15:00', '17:00'].map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setDeadline(t)}
                          className={`px-1.5 py-0.5 rounded ${
                            deadline === t ? 'text-amber-400 underline' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="time"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white font-mono tabular-nums focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-200 font-bold mb-1.5">المسؤول (فني / مندوب) *</label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    list="daily-goal-modal-assignees"
                    value={assigneeName}
                    onChange={(e) => setAssigneeName(e.target.value)}
                    placeholder="م. مالك حريبات أو م. عز الدين بدارين"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-amber-500"
                  />
                  <datalist id="daily-goal-modal-assignees">
                    {suggestedAssignees.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-slate-200 font-bold mb-1.5">الفريق</label>
                  <select
                    value={teamRole}
                    onChange={(e) => setTeamRole(e.target.value as DailyGoalRole)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="sales">فريق المبيعات</option>
                    <option value="technician">الفنيون</option>
                    <option value="all">مشترك (الكل)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-4">
                  <label className="block text-slate-200 font-bold mb-1.5">الهدف الرقمي (اختياري)</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={targetValue}
                    onChange={(e) => setTargetValue(e.target.value)}
                    placeholder="25000"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white font-mono tabular-nums focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-slate-200 font-bold mb-1.5">الوحدة</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={unitLabel}
                    onChange={(e) => setUnitLabel(e.target.value)}
                    placeholder="₪ / زيارة"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-slate-200 font-bold mb-1.5">ملاحظات إضافية</label>
                  <input
                    type="text"
                    maxLength={400}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="تفاصيل الموقع أو العميل..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 font-semibold transition"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black shadow-lg shadow-amber-500/20 transition flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  حفظ الهدف اليومي
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
