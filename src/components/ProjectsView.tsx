import React, { useMemo, useState } from 'react';
import { Client, Project, ProjectStatus, Product } from '../types';
import {
  FolderKanban,
  Plus,
  MapPin,
  Calendar,
  UserCheck,
  Eye,
  X,
  Upload,
  FileText,
  AlertTriangle,
  Search,
  Trash2,
  Archive,
  ArchiveRestore,
  CheckSquare,
  Square,
  CheckCircle2,
} from 'lucide-react';
import { useAppSettings } from '../contexts/SettingsContext';

interface ProjectsViewProps {
  projects: Project[];
  products: Product[];
  clients?: Client[];
  onAddProject: (proj: Project) => void;
  onUpdateProjectStatus: (projId: string, status: ProjectStatus) => void;
  onUpdateProject?: (proj: Project) => void;
  onToggleMilestoneStatus?: (projId: string, milestoneId: string) => void;
  onDeleteProject?: (projId: string) => void;
  onDeleteProjectsBatch?: (projIds: string[]) => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  products,
  clients = [],
  onAddProject,
  onUpdateProjectStatus,
  onUpdateProject,
  onToggleMilestoneStatus,
  onDeleteProject,
  onDeleteProjectsBatch,
}) => {
  const { settings, currencySymbol, formatMoney, convertToIls } = useAppSettings();
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all');
  const [viewMode, setViewMode] = useState<'active' | 'archived'>('active');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteDialog, setDeleteDialog] = useState<
    | { mode: 'single'; project: Project }
    | { mode: 'batch'; ids: string[] }
    | null
  >(null);
  const [actionToast, setActionToast] = useState<string | null>(null);

  const notifyAction = (msg: string) => {
    setActionToast(msg);
    window.setTimeout(() => setActionToast(null), 3500);
  };

  // New project form state
  const [newProject, setNewProject] = useState({
    clientId: '',
    clientName: '',
    clientPhone: '',
    clientAddress: '',
    gpsLocation: '',
    projectName: '',
    totalContractValue: 10000,
    assignedEngineer: 'م. مالك حريبات',
    notes: ''
  });

  const activeProjects = useMemo(() => projects.filter((p) => !p.isArchived), [projects]);
  const archivedProjects = useMemo(() => projects.filter((p) => Boolean(p.isArchived)), [projects]);

  const baseList = viewMode === 'archived' ? archivedProjects : activeProjects;

  const filteredProjects = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return baseList.filter((p) => {
      const matchStatus = statusFilter === 'all' || p.status === statusFilter;
      const matchQuery =
        !q ||
        p.projectName.toLowerCase().includes(q) ||
        p.clientName.toLowerCase().includes(q) ||
        (p.clientPhone || '').toLowerCase().includes(q) ||
        p.clientAddress.toLowerCase().includes(q) ||
        p.assignedEngineer.toLowerCase().includes(q);
      return matchStatus && matchQuery;
    });
  }, [baseList, searchTerm, statusFilter]);

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const allFilteredSelected =
    filteredProjects.length > 0 && filteredProjects.every((p) => selectedIds.includes(p.id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredProjects.map((p) => p.id));
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...filteredProjects.map((p) => p.id)]);
      setSelectedIds(Array.from(merged));
    }
  };

  const handleArchiveProject = (proj: Project, archive: boolean) => {
    if (!onUpdateProject) return;
    const updated: Project = {
      ...proj,
      isArchived: archive,
      archivedAt: archive ? new Date().toISOString() : undefined,
    };
    onUpdateProject(updated);
    if (selectedProject?.id === proj.id) {
      setSelectedProject(updated);
    }
    setSelectedIds((prev) => prev.filter((id) => id !== proj.id));
    notifyAction(archive ? `تمت أرشفة المشروع "${proj.projectName}".` : `تمت استعادة المشروع "${proj.projectName}" إلى المشاريع النشطة.`);
  };

  const handleBatchArchive = (archive: boolean) => {
    if (!onUpdateProject || selectedIds.length === 0) return;
    const idSet = new Set(selectedIds);
    const nowIso = new Date().toISOString();
    projects
      .filter((p) => idSet.has(p.id))
      .forEach((proj) => {
        onUpdateProject({
          ...proj,
          isArchived: archive,
          archivedAt: archive ? nowIso : undefined,
        });
      });
    notifyAction(
      archive
        ? `تمت أرشفة ${selectedIds.length} مشاريع بنجاح.`
        : `تمت استعادة ${selectedIds.length} مشاريع إلى القائمة النشطة.`
    );
    setSelectedIds([]);
  };

  const executeConfirmedDelete = () => {
    if (!deleteDialog) return;
    if (deleteDialog.mode === 'single') {
      const targetId = deleteDialog.project.id;
      onDeleteProject?.(targetId);
      setSelectedIds((prev) => prev.filter((id) => id !== targetId));
      if (selectedProject?.id === targetId) setSelectedProject(null);
      notifyAction(`تم حذف المشروع "${deleteDialog.project.projectName}" نهائياً.`);
    } else {
      const ids = deleteDialog.ids;
      if (onDeleteProjectsBatch) {
        onDeleteProjectsBatch(ids);
      } else if (onDeleteProject) {
        ids.forEach((id) => onDeleteProject(id));
      }
      if (selectedProject && ids.includes(selectedProject.id)) {
        setSelectedProject(null);
      }
      setSelectedIds([]);
      notifyAction(`تم حذف ${ids.length} مشاريع نهائياً.`);
    }
    setDeleteDialog(null);
  };

  const statusMap: Record<ProjectStatus, { label: string; color: string }> = {
    survey: { label: 'قيد المعاينة', color: 'bg-blue-500/20 text-blue-400 border-blue-500/30' },
    quotation: { label: 'عرض سعر', color: 'bg-purple-500/20 text-purple-400 border-purple-500/30' },
    active: { label: 'قيد التنفيذ', color: 'bg-amber-500/20 text-amber-400 border-amber-500/30' },
    installed: { label: 'تم التركيب', color: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' },
    warranty: { label: 'فترة الضمان', color: 'bg-cyan-500/20 text-cyan-400 border-cyan-500/30' },
    canceled: { label: 'ملغى / مسترد', color: 'bg-rose-500/20 text-rose-400 border-rose-500/30' },
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const contractIls = convertToIls(Number(newProject.totalContractValue) || 0);
    const matchedClient =
      clients.find((c) => c.id === newProject.clientId) ||
      clients.find((c) => c.name.trim().toLowerCase() === newProject.clientName.trim().toLowerCase());
    const created: Project = {
      id: `proj-${Date.now()}`,
      clientId: matchedClient?.id || `cli-${Date.now()}`,
      clientName: newProject.clientName,
      clientPhone: newProject.clientPhone,
      clientAddress: newProject.clientAddress,
      gpsLocation: newProject.gpsLocation,
      projectName: newProject.projectName,
      status: 'survey',
      totalContractValue: contractIls,
      startDate: new Date().toISOString().split('T')[0],
      assignedEngineer: newProject.assignedEngineer,
      materials: [],
      milestones: [
        { id: `m-${Date.now()}`, title: 'دفعة مقدمة', amount: Number((contractIls * 0.5).toFixed(2)), dueDate: new Date().toISOString().split('T')[0], status: 'pending' }
      ],
      sitePhotos: [],
      notes: newProject.notes
    };
    onAddProject(created);
    setIsNewModalOpen(false);
    setNewProject({
      clientId: '',
      clientName: '',
      clientPhone: '',
      clientAddress: '',
      gpsLocation: '',
      projectName: '',
      totalContractValue: 10000,
      assignedEngineer: 'م. مالك حريبات',
      notes: ''
    });
  };

  return (
    <div className="space-y-6">
      
      {/* Header action */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-lg">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <FolderKanban className="w-6 h-6 text-amber-400" />
            إدارة المشاريع ومواقع التركيب (Project Accounting)
          </h2>
          <p className="text-xs text-slate-400 mt-1">تتبع تكاليف المواد، حالة التركيب، الأرباح، وربط الفنيين بالمواقع.</p>
        </div>
        <button
          onClick={() => setIsNewModalOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-amber-500 transition flex items-center gap-2"
        >
          <Plus className="w-5 h-5" />
          إنشاء مشروع جديد
        </button>
      </div>

      {actionToast && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {actionToast}
          </span>
          <button type="button" onClick={() => setActionToast(null)} className="text-emerald-200 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Active vs Archive Switcher + Search & Status Filter */}
      <div className="space-y-3 bg-slate-900/85 p-4 rounded-2xl border border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex bg-slate-950 border border-slate-800 rounded-xl p-1 gap-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setViewMode('active');
                setSelectedIds([]);
              }}
              className={`px-3.5 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 ${
                viewMode === 'active'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <FolderKanban className="w-3.5 h-3.5" />
              المشاريع النشطة ({activeProjects.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('archived');
                setSelectedIds([]);
              }}
              className={`px-3.5 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 ${
                viewMode === 'archived'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              الأرشيف ({archivedProjects.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {filteredProjects.length > 0 && (
              <button
                type="button"
                onClick={toggleSelectAllFiltered}
                className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 hover:border-amber-500/50 text-xs font-bold text-slate-200 flex items-center gap-1.5 transition"
              >
                {allFilteredSelected ? (
                  <CheckSquare className="w-4 h-4 text-amber-400" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400" />
                )}
                {allFilteredSelected ? 'إلغاء تحديد الكل' : `تحديد الكل (${filteredProjects.length})`}
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="بحث باسم المشروع، العميل، رقم الهاتف، العنوان، أو المهندس..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl pr-9 pl-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
          >
            <option value="all">جميع الحالات ({baseList.length})</option>
            <option value="survey">قيد المعاينة</option>
            <option value="quotation">عرض سعر</option>
            <option value="active">قيد التنفيذ</option>
            <option value="installed">تم التركيب</option>
            <option value="warranty">فترة الضمان</option>
            <option value="canceled">ملغى / مسترد</option>
          </select>
        </div>

        {/* Batch Action Bar */}
        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-500/10 border border-amber-500/40 rounded-xl px-4 py-2.5 text-xs">
            <span className="font-black text-amber-300">
              تم تحديد {selectedIds.length} مشروع
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {onUpdateProject && (
                <button
                  type="button"
                  onClick={() => handleBatchArchive(viewMode !== 'archived')}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600 font-bold flex items-center gap-1.5 transition"
                >
                  {viewMode === 'archived' ? (
                    <>
                      <ArchiveRestore className="w-3.5 h-3.5 text-emerald-400" />
                      استعادة المحدد
                    </>
                  ) : (
                    <>
                      <Archive className="w-3.5 h-3.5 text-amber-400" />
                      أرشفة المحدد
                    </>
                  )}
                </button>
              )}
              {(onDeleteProjectsBatch || onDeleteProject) && (
                <button
                  type="button"
                  onClick={() => setDeleteDialog({ mode: 'batch', ids: [...selectedIds] })}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black flex items-center gap-1.5 transition shadow"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  حذف المحدد ({selectedIds.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 text-slate-300 hover:text-white"
              >
                إلغاء التحديد
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Empty State */}
      {filteredProjects.length === 0 ? (
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-10 text-center space-y-2">
          {viewMode === 'archived' ? (
            <Archive className="w-10 h-10 text-slate-500 mx-auto" />
          ) : (
            <FolderKanban className="w-10 h-10 text-slate-500 mx-auto" />
          )}
          <h3 className="text-sm font-bold text-white">
            {viewMode === 'archived' ? 'لا توجد مشاريع مؤرشفة حالياً' : 'لا توجد مشاريع مطابقة'}
          </h3>
          <p className="text-xs text-slate-400">
            {viewMode === 'archived'
              ? 'يمكنك أرشفة أي مشروع مكتمل أو قديم من قائمة المشاريع النشطة للحفاظ على ترتيب العمل.'
              : 'أضف مشروعاً جديداً أو عدّل كلمات البحث.'}
          </p>
        </div>
      ) : (
        /* Projects Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredProjects.map((proj) => {
            const badge = statusMap[proj.status];
            const totalMaterialCost = proj.materials.reduce((sum, m) => sum + (m.quantity * m.unitCost), 0);
            const estimatedProfit = proj.totalContractValue - totalMaterialCost;
            const profitMargin = proj.totalContractValue > 0 ? Math.round((estimatedProfit / proj.totalContractValue) * 100) : 0;
            const isSelected = selectedIds.includes(proj.id);

            return (
              <div
                key={proj.id}
                className={`bg-slate-900/90 rounded-2xl border p-5 shadow-lg flex flex-col justify-between transition ${
                  isSelected
                    ? 'border-amber-500 ring-1 ring-amber-500/40'
                    : 'border-slate-800 hover:border-amber-500/40'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleSelectId(proj.id)}
                        className={`p-1 rounded-lg border transition ${
                          isSelected
                            ? 'bg-amber-500 border-amber-400 text-slate-950'
                            : 'bg-slate-950 border-slate-700 text-slate-400 hover:border-amber-400'
                        }`}
                        title={isSelected ? 'إلغاء تحديد المشروع' : 'تحديد المشروع'}
                        aria-label={`تحديد مشروع ${proj.projectName}`}
                      >
                        {isSelected ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                      </button>
                      <span className={`text-xs px-2.5 py-1 rounded-full border ${badge.color}`}>
                        {badge.label}
                      </span>
                    </div>
                    <span className="text-xs text-slate-400 font-mono">#{proj.id}</span>
                  </div>

                  <div>
                    <h3 className="font-bold text-white text-base leading-snug">{proj.projectName}</h3>
                    <p className="text-xs text-amber-400 font-medium mt-1">{proj.clientName}</p>
                  </div>

                  <div className="space-y-1.5 text-xs text-slate-300 pt-2 border-t border-slate-800">
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-amber-400" />
                      <span className="truncate">{proj.clientAddress}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <UserCheck className="w-3.5 h-3.5 text-amber-400" />
                      <span>المهندس: {proj.assignedEngineer}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Calendar className="w-3.5 h-3.5 text-amber-400" />
                      <span>تاريخ البدء: {proj.startDate}</span>
                    </div>
                  </div>

                  {/* Financial Summary Box */}
                  <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800/80 grid grid-cols-2 gap-2 text-center">
                    <div>
                      <span className="text-[11px] text-slate-400">قيمة العقد</span>
                      <p className="text-sm font-black text-amber-400 font-mono">{formatMoney(proj.totalContractValue)}</p>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400">الربح التقديري</span>
                      <p className="text-sm font-black text-emerald-400 font-mono">{formatMoney(estimatedProfit)} ({profitMargin}%)</p>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="mt-4 pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedProject(proj)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-amber-400 hover:bg-slate-700 text-xs font-medium flex items-center gap-1.5 transition"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    تفاصيل
                  </button>

                  <div className="flex items-center gap-1.5">
                    <select
                      value={proj.status}
                      onChange={(e) => onUpdateProjectStatus(proj.id, e.target.value as ProjectStatus)}
                      className="bg-slate-800 text-white text-xs rounded px-2 py-1 border border-slate-700 focus:outline-none"
                    >
                      <option value="survey">معاينة</option>
                      <option value="quotation">عرض سعر</option>
                      <option value="active">تنفيذ</option>
                      <option value="installed">مكتمل</option>
                      <option value="warranty">ضمان</option>
                      <option value="canceled">ملغى</option>
                    </select>

                    {onUpdateProject && (
                      <button
                        type="button"
                        onClick={() => handleArchiveProject(proj, !proj.isArchived)}
                        className={`p-1.5 rounded-lg border transition ${
                          proj.isArchived
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                            : 'bg-slate-800 text-amber-300 border-slate-700 hover:bg-slate-700'
                        }`}
                        title={proj.isArchived ? 'استعادة المشروع' : 'أرشفة المشروع'}
                      >
                        {proj.isArchived ? <ArchiveRestore className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                      </button>
                    )}

                    {onDeleteProject && (
                      <button
                        type="button"
                        onClick={() => setDeleteDialog({ mode: 'single', project: proj })}
                        className="p-1.5 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/25 transition"
                        title="حذف المشروع"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Project 360 View Modal */}
      {selectedProject && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-6">
            
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <span className="text-xs text-amber-400 font-semibold uppercase tracking-wider">ملف المشروع 360 درجة</span>
                <h3 className="text-xl font-bold text-white">{selectedProject.projectName}</h3>
              </div>
              <div className="flex items-center gap-2">
                {onUpdateProject && (
                  <button
                    type="button"
                    onClick={() => handleArchiveProject(selectedProject, !selectedProject.isArchived)}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-bold flex items-center gap-1.5 transition"
                  >
                    {selectedProject.isArchived ? (
                      <>
                        <ArchiveRestore className="w-3.5 h-3.5 text-emerald-400" />
                        استعادة
                      </>
                    ) : (
                      <>
                        <Archive className="w-3.5 h-3.5" />
                        أرشفة
                      </>
                    )}
                  </button>
                )}
                {onDeleteProject && (
                  <button
                    type="button"
                    onClick={() => setDeleteDialog({ mode: 'single', project: selectedProject })}
                    className="px-3 py-1.5 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 hover:bg-red-500/25 text-xs font-bold flex items-center gap-1.5 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    حذف المشروع
                  </button>
                )}
                <button
                  onClick={() => setSelectedProject(null)}
                  className="p-2 rounded-xl bg-slate-800 text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Grid details */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              
              {/* Col 1: Client & Location */}
              <div className="space-y-4 bg-slate-950/50 p-4 rounded-xl border border-slate-800">
                <h4 className="text-sm font-bold text-amber-400 flex items-center gap-2">
                  <UserCheck className="w-4 h-4" /> بيانات العميل والموقع
                </h4>
                <div className="space-y-2 text-xs text-slate-300">
                  <p><strong className="text-white">العميل:</strong> {selectedProject.clientName}</p>
                  <p><strong className="text-white">الهاتف:</strong> {selectedProject.clientPhone}</p>
                  <p><strong className="text-white">العنوان:</strong> {selectedProject.clientAddress}</p>
                  {selectedProject.gpsLocation && (
                    <a
                      href={selectedProject.gpsLocation}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-amber-400 hover:underline mt-2 font-medium"
                    >
                      <MapPin className="w-3.5 h-3.5" /> فتح الموقع على خرائط جوجل
                    </a>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-800">
                  <p className="text-xs text-slate-400">مهندس الموقع المسؤول:</p>
                  <p className="text-sm font-bold text-white mt-0.5">{selectedProject.assignedEngineer}</p>
                </div>
              </div>

              {/* Col 2: Materials used */}
              <div className="space-y-4 bg-slate-950/50 p-4 rounded-xl border border-slate-800 md:col-span-2">
                <h4 className="text-sm font-bold text-amber-400 flex items-center gap-2">
                  <FileText className="w-4 h-4" /> المواد والمعدات المصروفة للمشروع
                </h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-right text-xs text-slate-300">
                    <thead className="bg-slate-900 text-slate-400">
                      <tr>
                        <th className="p-2.5">الصنف</th>
                        <th className="p-2.5">الكمية</th>
                        <th className="p-2.5">سعر التكلفة</th>
                        <th className="p-2.5">الإجمالي</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {selectedProject.materials.map((m, idx) => (
                        <tr key={idx}>
                          <td className="p-2.5 text-white font-medium">{m.productName}</td>
                          <td className="p-2.5">{m.quantity}</td>
                          <td className="p-2.5 font-mono">{formatMoney(m.unitCost)}</td>
                          <td className="p-2.5 font-bold font-mono text-amber-400">{formatMoney(m.quantity * m.unitCost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Milestones / Payments */}
                <h4 className="text-sm font-bold text-amber-400 pt-2">دفعات العقد والمستحقات</h4>
                <div className="space-y-2">
                  {selectedProject.milestones.map((milestone) => (
                    <div key={milestone.id} className="flex items-center justify-between bg-slate-900 p-2.5 rounded-lg border border-slate-800 text-xs">
                      <div>
                        <span className="font-bold text-white">{milestone.title}</span>
                        <span className="text-slate-400 block text-[11px]">موعد الاستحقاق: {milestone.dueDate}</span>
                      </div>
                      <div className="text-left">
                        <span className="font-bold font-mono text-amber-400 block">{formatMoney(milestone.amount)}</span>
                        {onToggleMilestoneStatus ? (
                          <button
                            type="button"
                            onClick={() => {
                              onToggleMilestoneStatus(selectedProject.id, milestone.id);
                              setSelectedProject({
                                ...selectedProject,
                                milestones: selectedProject.milestones.map((m) =>
                                  m.id === milestone.id ? { ...m, status: m.status === 'paid' ? 'pending' : 'paid' } : m
                                ),
                              });
                            }}
                            className={`text-[10px] px-2 py-0.5 rounded font-medium transition cursor-pointer ${milestone.status === 'paid' ? 'bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30' : 'bg-amber-500/20 text-amber-400 hover:bg-amber-500/30'}`}
                            title="انقر لتبديل حالة الدفعة"
                          >
                            {milestone.status === 'paid' ? '✓ تم الدفع' : 'معلق (انقر للتحصيل)'}
                          </button>
                        ) : (
                          <span className={`text-[10px] px-2 py-0.5 rounded font-medium ${milestone.status === 'paid' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400'}`}>
                            {milestone.status === 'paid' ? 'تم الدفع' : 'معلق'}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

              </div>

            </div>

            {/* Photos & Notes */}
            <div className="bg-slate-950/50 p-4 rounded-xl border border-slate-800 space-y-3">
              <h4 className="text-sm font-bold text-amber-400 flex items-center gap-2">
                <Upload className="w-4 h-4" /> صور الموقع وتقارير الفنيين
              </h4>
              {selectedProject.sitePhotos.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {selectedProject.sitePhotos.map((photo, i) => (
                    <img key={i} src={photo} alt="site" className="w-full h-24 object-cover rounded-lg border border-slate-700" />
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400">لا توجد صور مرفوعة حتى الآن. يمكن للفني رفع الصور من تطبيق الموبايل الميداني.</p>
              )}
              <div className="pt-2 text-xs text-slate-300">
                <strong className="text-white">ملاحظات الموقع:</strong> {selectedProject.notes || 'لا توجد ملاحظات إضافية.'}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setSelectedProject(null)}
                className="px-5 py-2 rounded-xl bg-slate-800 text-white hover:bg-slate-700 text-sm font-medium transition"
              >
                إغلاق
              </button>
            </div>

          </div>
        </div>
      )}

      {/* New Project Modal */}
      {isNewModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white">إنشاء مشروع طاقة شمسية جديد</h3>
              <button onClick={() => setIsNewModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4 text-xs">
              {clients.length > 0 && (
                <div>
                  <label className="block text-slate-300 font-medium mb-1">اختيار من العملاء المسجلين (اختياري)</label>
                  <select
                    value={newProject.clientId}
                    onChange={(e) => {
                      const c = clients.find((cl) => cl.id === e.target.value);
                      if (c) {
                        setNewProject({
                          ...newProject,
                          clientId: c.id,
                          clientName: c.name,
                          clientPhone: c.phone,
                          clientAddress: c.address,
                        });
                      } else {
                        setNewProject({ ...newProject, clientId: '' });
                      }
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-amber-400"
                  >
                    <option value="">-- عميل جديد / إدخال يدوي --</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.phone ? `(${c.phone})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-slate-300 font-medium mb-1">اسم المشروع (مثلاً: مصنع النور 50kW)</label>
                <input
                  type="text"
                  required
                  value={newProject.projectName}
                  onChange={(e) => setNewProject({ ...newProject, projectName: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-amber-400"
                  placeholder="أدخل اسم المشروع"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">اسم العميل</label>
                  <input
                    type="text"
                    required
                    value={newProject.clientName}
                    onChange={(e) => setNewProject({ ...newProject, clientName: e.target.value, clientId: '' })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-amber-400"
                    placeholder="اسم العميل"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">رقم الهاتف</label>
                  <input
                    type="text"
                    required
                    value={newProject.clientPhone}
                    onChange={(e) => setNewProject({ ...newProject, clientPhone: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-amber-400"
                    placeholder="059xxxxxxx"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">عنوان الموقع والمدينة</label>
                <input
                  type="text"
                  required
                  value={newProject.clientAddress}
                  onChange={(e) => setNewProject({ ...newProject, clientAddress: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-amber-400"
                  placeholder="المدينة - الحي"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">إجمالي قيمة العقد ({currencySymbol})</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={newProject.totalContractValue}
                    onChange={(e) => setNewProject({ ...newProject, totalContractValue: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:ring-1 focus:ring-amber-400"
                  />
                  {settings.showPriceWarnings && newProject.totalContractValue <= 0 && (
                    <p className="text-[10px] text-amber-400 mt-1 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" /> تنبيه: قيمة العقد صفرية أو سالبة
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">مهندس الموقع المسؤول</label>
                  <input
                    type="text"
                    required
                    value={newProject.assignedEngineer}
                    onChange={(e) => setNewProject({ ...newProject, assignedEngineer: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-amber-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">رابط خريطة Google Maps (اختياري)</label>
                <input
                  type="text"
                  value={newProject.gpsLocation}
                  onChange={(e) => setNewProject({ ...newProject, gpsLocation: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-amber-400"
                  placeholder="https://maps.google.com/?q=..."
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">ملاحظات أولية</label>
                <textarea
                  rows={2}
                  value={newProject.notes}
                  onChange={(e) => setNewProject({ ...newProject, notes: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-1 focus:ring-amber-400"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 font-medium"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold hover:bg-amber-400 transition"
                >
                  حفظ وإنشاء المشروع
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Safe Delete Confirmation Modal */}
      {deleteDialog && (
        <div className="fixed inset-0 z-[60] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/40 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-rose-400" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black text-white">
                  {deleteDialog.mode === 'single'
                    ? 'هل أنت متأكد من حذف المشروع؟'
                    : `هل أنت متأكد من حذف ${deleteDialog.ids.length} مشاريع؟`}
                </h3>
                {deleteDialog.mode === 'single' && (
                  <p className="text-xs font-bold text-amber-300">{deleteDialog.project.projectName}</p>
                )}
                <p className="text-xs text-slate-400">لن يمكن التراجع عن العملية.</p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setDeleteDialog(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={executeConfirmedDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-1.5 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                حذف المشروع
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
