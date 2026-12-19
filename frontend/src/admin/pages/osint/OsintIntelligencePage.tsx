import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Layers,
  CheckCircle,
  EyeOff,
  Wrench,
  Search,
  SlidersHorizontal,
  Plus,
  Edit2,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  User,
  Globe,
  MapPin,
  Phone,
  Skull,
  Database,
  Zap,
  Share2,
  Shield,
  Archive,
  ArrowUpRight,
  CheckCircle2,
  X,
  FileText,
  HelpCircle,
  Move,
  ExternalLink,
  Filter,
} from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { adminClient } from '../../api/adminClient';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useAuth } from '../../../context/AuthContext';

// ─── Interfaces ───────────────────────────────────────────────────────────────

export interface IOsintCategory {
  _id: string;
  name: string;
  description: string;
  toolsCount: number;
  status: 'active' | 'inactive';
  visibility: 'visible_to_lew' | 'hidden_from_lew';
  sortOrder: number;
  iconName: string;
}

// ─── Empty Initial State ─────────────────────────────────────────────────────

const EMPTY_CATEGORY_SUMMARY = {
  totalCategories: 0,
  activeCategories: 0,
  hiddenCategories: 0,
  totalTools: 0,
};

export const OsintIntelligencePage: React.FC = () => {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
  const navigate = useNavigate();
  const [categories, setCategories] = useState<IOsintCategory[]>([]);
  const [catSummary, setCatSummary] = useState(EMPTY_CATEGORY_SUMMARY);
  const [loading, setLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'categories' | 'tools' | 'sources' | 'feeds' | 'settings'>('categories');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<string>('10');
  const [confirmDeleteCat, setConfirmDeleteCat] = useState<IOsintCategory | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Modals state
  const [addModalOpen, setAddModalOpen] = useState<boolean>(false);
  const [editingCategory, setEditingCategory] = useState<IOsintCategory | null>(null);
  const [name, setName] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [toolsCount, setToolsCount] = useState<number>(1);
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [visibility, setVisibility] = useState<'visible_to_lew' | 'hidden_from_lew'>('visible_to_lew');
  const [sortOrder, setSortOrder] = useState<number>(1);
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Auto-dismiss toast
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  // Fetch categories from backend
  const fetchCategories = useCallback(async () => {
    try {
      setLoading(true);
      const params: Record<string, string> = {};
      if (searchQuery.trim()) params.q = searchQuery.trim();
      if (statusFilter !== 'all') params.status = statusFilter;

      const [catRes, sumRes] = await Promise.all([
        adminClient.get('/osint/categories', { params }),
        adminClient.get('/osint/categories/summary'),
      ]);
      setCategories(Array.isArray(catRes.data?.data) ? catRes.data.data : []);
      if (sumRes.data?.data) setCatSummary(sumRes.data.data);
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to load OSINT categories');
    } finally {
      setLoading(false);
    }
  }, [searchQuery, statusFilter]);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  // Client filtering
  const filteredCategories = useMemo(() => {
    return categories.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const mName = c.name.toLowerCase().includes(q);
        const mDesc = c.description.toLowerCase().includes(q);
        if (!mName && !mDesc) return false;
      }
      return true;
    });
  }, [categories, statusFilter, searchQuery]);

  // Save new category
  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !description.trim()) {
      setToast('Name and description are required.');
      return;
    }

    try {
      setSubmitting(true);
      if (editingCategory) {
        await adminClient.patch(`/osint/categories/${editingCategory._id}`, {
          name: name.trim(),
          description: description.trim(),
          toolsCount,
          status,
          visibility,
          sortOrder,
        });
        setToast(`Category ${name.trim()} updated successfully.`);
      } else {
        await adminClient.post('/osint/categories', {
          name: name.trim(),
          description: description.trim(),
          toolsCount,
          status,
          visibility,
          sortOrder,
        });
        setToast(`Category ${name.trim()} added successfully.`);
      }

      setAddModalOpen(false);
      setEditingCategory(null);
      setName('');
      setDescription('');
      fetchCategories();
    } catch (err: any) {
      setToast(err.response?.data?.error?.message || 'Failed to save category');
    } finally {
      setSubmitting(false);
    }
  };

  // Delete category
  const handleDeleteCategory = async (cat: IOsintCategory) => {
    try {
      await adminClient.delete(`/osint/categories/${cat._id}`);
      setToast(`Category ${cat.name} deleted.`);
      await fetchCategories();
    } catch (err: any) {
      setToast(err?.response?.data?.error?.message || 'Failed to delete category');
    }
  };

  // Helper for Category Icon
  const renderCategoryIcon = (iconName: string) => {
    const props = { className: 'w-3.5 h-3.5 text-purple-600 dark:text-purple-400' };
    switch (iconName.toLowerCase()) {
      case 'user':
        return <User {...props} />;
      case 'globe':
        return <Globe {...props} />;
      case 'mappin':
        return <MapPin {...props} />;
      case 'phone':
        return <Phone {...props} />;
      case 'skull':
        return <Skull {...props} />;
      case 'database':
        return <Database {...props} />;
      case 'zap':
        return <Zap {...props} />;
      case 'share2':
        return <Share2 {...props} />;
      case 'shield':
        return <Shield {...props} />;
      case 'archive':
        return <Archive {...props} />;
      default:
        return <Layers {...props} />;
    }
  };

  // KPI Array
  const kpis = [
    {
      title: 'Total Categories',
      value: String(catSummary.totalCategories),
      subtitle: 'In database',
      icon: Layers,
      glow: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20',
    },
    {
      title: 'Active',
      value: String(catSummary.activeCategories),
      subtitle: 'Enabled categories',
      icon: CheckCircle,
      glow: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20',
    },
    {
      title: 'Hidden',
      value: String(catSummary.hiddenCategories),
      subtitle: 'Not visible to LEW',
      icon: EyeOff,
      glow: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20',
    },
    {
      title: 'Total Tools',
      value: String(catSummary.totalTools),
      subtitle: 'Across all categories',
      icon: Wrench,
      glow: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20',
    },
  ];

  return (
    <div className="space-y-4 max-w-[1600px] mx-auto pb-12 font-sans transition-colors duration-200">
      {/* ─── 1. TOP SUB-NAV TABS ────────────────────────────────────────────── */}
      <div className="flex items-center gap-6 border-b border-[var(--line)] pb-2 overflow-x-auto text-xs font-semibold">
        {[
          { key: 'categories', label: 'Categories', disabled: false },
          { key: 'tools', label: 'Tools (Not available yet)', disabled: true },
          { key: 'sources', label: 'Data Sources (Not available yet)', disabled: true },
          { key: 'feeds', label: 'Threat Feeds (Not available yet)', disabled: true },
          { key: 'settings', label: 'Dashboard Settings (Not available yet)', disabled: true },
        ].map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              disabled={tab.disabled}
              title={tab.disabled ? 'Not available yet' : undefined}
              onClick={() => setActiveTab(tab.key as any)}
              className={`pb-1.5 transition-colors relative whitespace-nowrap ${
                tab.disabled
                  ? 'text-[var(--muted-soft)] opacity-50 cursor-not-allowed'
                  : isActive
                  ? 'text-purple-600 dark:text-purple-400 font-bold'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              {tab.label}
              {isActive && (
                <span className="absolute bottom-[-9px] left-0 right-0 h-0.5 bg-purple-600 dark:bg-purple-400 rounded-full" />
              )}
            </button>
          );
        })}
      </div>

      {/* ─── 2. TITLE & ACTION BUTTON ───────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-1">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-[var(--text)] tracking-tight">
            OSINT Categories
          </h2>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Manage OSINT intelligence categories that will be available to LEW users.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingCategory(null);
            setName('');
            setDescription('');
            setToolsCount(1);
            setStatus('active');
            setVisibility('visible_to_lew');
            setSortOrder(categories.length + 1);
            setAddModalOpen(true);
          }}
          className="h-8 px-3.5 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-bold text-xs inline-flex items-center gap-1.5 hover:brightness-110 shadow-sm transition-all"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Category</span>
        </button>
      </div>

      {/* ─── 3. TOP ROW: 4 KPI CARDS ────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((kpi) => (
          <div
            key={kpi.title}
            className="bg-[var(--panel)] border border-[var(--line)] hover:border-purple-500/40 rounded-xl p-3.5 shadow-sm dark:shadow-lg transition-all"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-medium text-[var(--muted)] truncate">{kpi.title}</span>
              <div className={`w-6 h-6 rounded-lg ${kpi.glow} flex items-center justify-center shrink-0`}>
                <kpi.icon className="w-3.5 h-3.5" />
              </div>
            </div>
            <div className="text-xl sm:text-2xl font-black text-[var(--text)] mt-1.5 tracking-tight">
              {kpi.value}
            </div>
            <div className="mt-1 text-[10px] font-mono text-[var(--muted-soft)]">
              {kpi.subtitle}
            </div>
          </div>
        ))}
      </div>

      {/* ─── 4. OSINT CATEGORIES TABLE (WHOLE ROW WIDTH) ─────────────────────── */}
      <div className="w-full bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3.5">
        {/* Table Filter Top Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
          <div className="relative min-w-[240px] flex-1 sm:max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-soft)] pointer-events-none" />
            <input
              type="text"
              placeholder="Search categories..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-8 pl-8 pr-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] placeholder:text-[var(--muted-soft)] focus:outline-none focus:border-purple-400"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs text-[var(--text)] px-2.5 focus:outline-none focus:border-purple-400"
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>

            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('all');
              }}
              title="Reset Filters"
              className="h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] hover:border-purple-400 text-xs text-[var(--text)] inline-flex items-center gap-1.5 transition-colors"
            >
              <SlidersHorizontal className="w-3 h-3 text-[var(--muted)]" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Full Width Table */}
        <div className="overflow-x-auto border border-[var(--line)] rounded-lg">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--panel-soft)] text-[var(--muted)] font-mono text-[10px] uppercase tracking-wider border-b border-[var(--line)]">
              <tr>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Category Name</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Description</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-center">Tools</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-center">Status</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-center">Visibility</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-center">Sort Order</th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {filteredCategories.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[var(--muted)] text-xs">
                    No OSINT categories found matching your query.
                  </td>
                </tr>
              ) : (
                filteredCategories.map((item) => (
                  <tr
                    key={item._id}
                    className="hover:bg-[var(--panel-soft)]/60 transition-colors"
                  >
                    {/* Category Name */}
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-lg bg-purple-500/10 border border-purple-500/20 flex items-center justify-center shrink-0">
                          {renderCategoryIcon(item.iconName)}
                        </div>
                        <span className="font-semibold text-xs text-[var(--text)] hover:text-purple-600 dark:hover:text-purple-400">
                          {item.name}
                        </span>
                      </div>
                    </td>

                    {/* Description */}
                    <td className="py-2.5 px-3 text-[var(--muted)] text-xs max-w-md truncate">
                      {item.description}
                    </td>

                    {/* Tools Count */}
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono text-center font-bold text-[var(--text)]">
                      {item.toolsCount}
                    </td>

                    {/* Status */}
                    <td className="py-2.5 px-3 whitespace-nowrap text-center">
                      {item.status === 'active' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-500 text-xs font-semibold">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          <span>Active</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-500 text-xs font-semibold">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                          <span>Inactive</span>
                        </span>
                      )}
                    </td>

                    {/* Visibility */}
                    <td className="py-2.5 px-3 whitespace-nowrap text-center">
                      {item.visibility === 'visible_to_lew' ? (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                          Visible to LEW
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/15 text-rose-500 border border-rose-500/30">
                          Hidden from LEW
                        </span>
                      )}
                    </td>

                    {/* Sort Order */}
                    <td className="py-2.5 px-3 whitespace-nowrap font-mono text-center text-xs text-[var(--muted)]">
                      {item.sortOrder}
                    </td>

                    {/* Actions */}
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          title="Edit Category"
                          onClick={() => {
                            setEditingCategory(item);
                            setName(item.name);
                            setDescription(item.description);
                            setToolsCount(item.toolsCount);
                            setStatus(item.status);
                            setVisibility(item.visibility);
                            setSortOrder(item.sortOrder);
                            setAddModalOpen(true);
                          }}
                          className="p-1 rounded bg-[var(--panel-soft)] hover:bg-purple-500/10 text-[var(--muted)] hover:text-purple-600 dark:hover:text-purple-300 border border-[var(--line)] transition-all"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {isSuperAdmin && (
                          <button
                            type="button"
                            title="Delete Category"
                            onClick={() => setConfirmDeleteCat(item)}
                            className="p-1 rounded bg-[var(--panel-soft)] hover:bg-rose-500/10 text-[var(--muted)] hover:text-rose-500 border border-[var(--line)] transition-all"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Table Footer / Pagination */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[var(--muted)] pt-1">
          <div>
            Showing <span className="font-semibold text-[var(--text)]">{filteredCategories.length > 0 ? 1 : 0}</span> to{' '}
            <span className="font-semibold text-[var(--text)]">{filteredCategories.length}</span> of{' '}
            <span className="font-semibold text-[var(--text)]">{catSummary.totalCategories}</span> categories
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors disabled:opacity-40"
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              className="w-7 h-7 rounded bg-purple-600 text-white font-bold flex items-center justify-center text-xs shadow-sm"
            >
              1
            </button>

            <button
              type="button"
              className="w-7 h-7 rounded border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors disabled:opacity-40"
              disabled={true}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <span className="text-[11px] ml-2 text-[var(--muted)]">Rows per page:</span>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(e.target.value)}
              className="h-7 rounded bg-[var(--panel-soft)] border border-[var(--line)] text-[11px] text-[var(--text)] px-2 ml-1 focus:outline-none"
            >
              <option value="10">10</option>
              <option value="25">25</option>
            </select>
          </div>
        </div>
      </div>

      {/* ─── 5. DEDICATED ROW: VISIBILITY DONUT + ACTIONS + GUIDELINES + HELP ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Card 1: Category Visibility Donut */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3 flex flex-col justify-between">
          <div>
            <h4 className="text-xs sm:text-sm font-bold text-[var(--text)] tracking-wide border-b border-[var(--line)] pb-2">
              Category Visibility
            </h4>
            <p className="text-[11px] text-[var(--muted)] mt-1">
              Control which categories are visible to LEW users.
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 py-1">
            <div className="relative w-24 h-24 shrink-0 mx-auto">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={[
                      {
                        name: 'Visible to LEW',
                        value: Math.max(0, catSummary.totalCategories - catSummary.hiddenCategories),
                        color: '#10b981',
                      },
                      { name: 'Hidden from LEW', value: catSummary.hiddenCategories, color: '#f43f5e' },
                    ]}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="65%"
                    outerRadius="90%"
                    paddingAngle={3}
                    stroke="none"
                  >
                    <Cell fill="#10b981" />
                    <Cell fill="#f43f5e" />
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-sm font-black text-[var(--text)] leading-tight">
                  {Math.max(0, catSummary.totalCategories - catSummary.hiddenCategories)}
                </span>
                <span className="text-[8px] uppercase tracking-wider text-emerald-500 font-bold">Visible</span>
              </div>
            </div>

            <div className="space-y-1.5 text-xs flex-1 min-w-0">
              <div className="flex items-center gap-1.5 text-[11px]">
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                <span className="text-[var(--text)] truncate">Visible to LEW</span>
              </div>
              <p className="text-[10px] text-[var(--muted)] font-mono pl-3.5">
                {Math.max(0, catSummary.totalCategories - catSummary.hiddenCategories)}
              </p>

              <div className="flex items-center gap-1.5 text-[11px] pt-1">
                <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                <span className="text-[var(--text)] truncate">Hidden from LEW</span>
              </div>
              <p className="text-[10px] text-[var(--muted)] font-mono pl-3.5">{catSummary.hiddenCategories}</p>
            </div>
          </div>
        </div>

        {/* Card 2: Quick Actions */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3 flex flex-col justify-between">
          <div>
            <h4 className="text-xs sm:text-sm font-bold text-[var(--text)] tracking-wide border-b border-[var(--line)] pb-2">
              Quick Actions
            </h4>
            <div className="space-y-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setEditingCategory(null);
                  setName('');
                  setDescription('');
                  setToolsCount(1);
                  setStatus('active');
                  setVisibility('visible_to_lew');
                  setSortOrder(categories.length + 1);
                  setAddModalOpen(true);
                }}
                className="w-full p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] hover:border-purple-400 text-left text-xs flex items-center justify-between group transition-colors"
              >
                <div className="flex items-center gap-2">
                  <Plus className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                  <span className="font-semibold text-[var(--text)]">Add New Category</span>
                </div>
                <ArrowUpRight className="w-3 h-3 text-[var(--muted)] group-hover:text-purple-500 transition-colors" />
              </button>

              <button
                type="button"
                disabled
                title="Not available yet"
                className="w-full p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-left text-xs flex items-center justify-between opacity-50 cursor-not-allowed"
              >
                <div className="flex items-center gap-2">
                  <Move className="w-3.5 h-3.5 text-[var(--muted-soft)]" />
                  <div>
                    <span className="font-semibold text-[var(--muted-soft)] block">Reorder Categories</span>
                    <span className="text-[10px] text-[var(--muted)] block">Not available yet</span>
                  </div>
                </div>
              </button>
            </div>
          </div>

          <span className="text-[10px] text-[var(--muted)]">Changes apply immediately across LEW</span>
        </div>

        {/* Card 3: Category Guidelines */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3 flex flex-col justify-between">
          <div>
            <h4 className="text-xs sm:text-sm font-bold text-[var(--text)] tracking-wide border-b border-[var(--line)] pb-2">
              Category Guidelines
            </h4>
            <div className="space-y-1.5 text-[11px] pt-1 text-[var(--muted)]">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Categories define OSINT domains</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Tools are added under categories</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Only visible categories shown to LEW</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Sort order defines display priority</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled
            title="Not available yet"
            className="w-full py-1.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-xs font-semibold text-[var(--muted-soft)] opacity-50 cursor-not-allowed text-center"
          >
            Not available yet
          </button>
        </div>

        {/* Card 4: Need Help? */}
        <div className="bg-[var(--panel)] border border-[var(--line)] rounded-xl p-4 shadow-sm dark:shadow-lg space-y-3 flex flex-col justify-between">
          <div>
            <h4 className="text-xs sm:text-sm font-bold text-[var(--text)] tracking-wide border-b border-[var(--line)] pb-2">
              Need Help?
            </h4>
            <p className="text-[11px] text-[var(--muted)] mt-1 leading-relaxed">
              Learn how to manage OSINT categories, tools and visibility settings.
            </p>
          </div>

          <div className="space-y-2 pt-2">
            <button
              type="button"
              disabled
              title="Not available yet"
              className="w-full py-1.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--muted-soft)] font-bold text-xs opacity-50 cursor-not-allowed text-center"
            >
              Not available yet
            </button>
          </div>
        </div>
      </div>

      {/* ─── MODAL: ADD / EDIT CATEGORY ──────────────────────────────────────── */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 font-sans">
          <div className="bg-[var(--panel)] border border-[var(--line)] rounded-2xl p-6 shadow-2xl max-w-lg w-full space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
              <div>
                <h3 className="font-bold text-base text-[var(--text)]">
                  {editingCategory ? 'Edit Category' : 'Add OSINT Category'}
                </h3>
                <p className="text-xs text-[var(--muted)]">Configure intelligence category properties for LEW</p>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="w-7 h-7 rounded-lg bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)] flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="space-y-3 text-xs">
              <div>
                <label className="block text-[var(--muted)] font-medium mb-1">Category Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Identity Intelligence"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-8 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="block text-[var(--muted)] font-medium mb-1">Description *</label>
                <textarea
                  required
                  rows={2}
                  placeholder="e.g. Search and analyze personal, professional and social media identities"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] focus:outline-none focus:border-purple-500 resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--muted)] font-medium mb-1">Initial Tools Count</label>
                  <input
                    type="number"
                    min={0}
                    value={toolsCount}
                    onChange={(e) => setToolsCount(parseInt(e.target.value, 10) || 0)}
                    className="w-full h-8 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] focus:outline-none focus:border-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-[var(--muted)] font-medium mb-1">Sort Order</label>
                  <input
                    type="number"
                    min={1}
                    value={sortOrder}
                    onChange={(e) => setSortOrder(parseInt(e.target.value, 10) || 1)}
                    className="w-full h-8 px-3 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] focus:outline-none focus:border-purple-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[var(--muted)] font-medium mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as any)}
                    className="w-full h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] focus:outline-none focus:border-purple-500"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[var(--muted)] font-medium mb-1">LEW Visibility</label>
                  <select
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as any)}
                    className="w-full h-8 px-2.5 rounded-lg bg-[var(--panel-soft)] border border-[var(--line)] text-[var(--text)] focus:outline-none focus:border-purple-500"
                  >
                    <option value="visible_to_lew">Visible to LEW</option>
                    <option value="hidden_from_lew">Hidden from LEW</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[var(--line)] pt-3.5">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--line)] bg-[var(--panel-soft)] text-[var(--muted)] hover:text-[var(--text)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-bold hover:brightness-110 shadow-sm disabled:opacity-50"
                >
                  {submitting ? 'Saving...' : editingCategory ? 'Update Category' : 'Create Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {confirmDeleteCat && (
        <ConfirmDialog
          open
          title="Delete OSINT Category"
          message={`Permanently delete the "${confirmDeleteCat.name}" OSINT category?`}
          confirmLabel="Delete"
          danger
          onConfirm={async () => {
            const target = confirmDeleteCat;
            setConfirmDeleteCat(null);
            await handleDeleteCategory(target);
          }}
          onCancel={() => setConfirmDeleteCat(null)}
        />
      )}

      {/* ─── TOAST NOTIFICATION ──────────────────────────────────────────────── */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-xl bg-[var(--panel)] border border-purple-500/50 text-[var(--text)] shadow-2xl text-xs flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-150">
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};

