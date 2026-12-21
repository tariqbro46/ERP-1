import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Plus, Trash2, Edit2, Loader2, Ruler, Hash, Search, X, AlertTriangle } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { erpService, deduplicateByName } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useNotification } from '../contexts/NotificationContext';
import { useSettings } from '../contexts/SettingsContext';
import { useSubscription } from '../hooks/useSubscription';
import { useCacheSync } from '../hooks/useCacheSync';
import { EditableHeader } from './EditableHeader';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { SkeletonLoader } from './SkeletonLoader';
import { UnitDecimalFilter, UnitSortOrder, UnitWorkbench } from './inventory/UnitWorkbench';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';

export function UnitMaster() {
  const { user, company } = useAuth();
  const { t } = useLanguage();
  const { checkLimit, isUnlimitedLimit } = useSubscription();
  const settings = useSettings();
  const isWorkbenchMode =
    settings.itemPageUiStyle === 'workbench' || settings.alterPageUiStyle === 'workbench';

  const [units, setUnits] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [decimalFilter, setDecimalFilter] = useState<UnitDecimalFilter>('all');
  const [sortOrder, setSortOrder] = useState<UnitSortOrder>('default');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<any>(null);
  const [pendingDeleteUnit, setPendingDeleteUnit] = useState<any>(null);
  const [name, setName] = useState('');
  const [formalName, setFormalName] = useState('');
  const [decimalPlaces, setDecimalPlaces] = useState(0);
  const deleteConfirmBtnRef = useRef<HTMLButtonElement | null>(null);
  const handledQueryRef = useRef<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const { showNotification } = useNotification();

  const openCreateModal = useCallback(() => {
    setEditingUnit(null);
    setName('');
    setFormalName('');
    setDecimalPlaces(0);
    setIsModalOpen(true);
  }, []);

  const openEditModal = useCallback((u: any) => {
    setEditingUnit(u);
    setName(u.name || '');
    setFormalName(u.formal_name || '');
    setDecimalPlaces(Number(u.decimal_places) || 0);
    setIsModalOpen(true);
  }, []);

  const closeFormModal = useCallback(() => {
    setIsModalOpen(false);
    setEditingUnit(null);
    setName('');
    setFormalName('');
    setDecimalPlaces(0);
    if (searchParams.get('new') || searchParams.get('edit')) {
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const isNew = searchParams.get('new') === 'true';
    const editId = searchParams.get('edit');
    const queryKey = isNew ? 'new' : editId ? `edit:${editId}` : null;

    if (!queryKey) {
      handledQueryRef.current = null;
      return;
    }

    if (handledQueryRef.current === queryKey) return;

    if (isNew) {
      handledQueryRef.current = queryKey;
      openCreateModal();
      setSearchParams({}, { replace: true });
      return;
    }

    if (editId && units.length > 0) {
      const target = units.find((u) => u.id === editId);
      if (target) {
        handledQueryRef.current = queryKey;
        openEditModal(target);
        setSearchParams({}, { replace: true });
      }
    }
  }, [searchParams, units, openCreateModal, openEditModal, setSearchParams]);

  useEffect(() => {
    fetchUnits();
  }, [user?.companyId]);

  const syncUnitsFromCache = useCallback(() => {
    if (!user?.companyId) return;
    const snap = erpService.getCachedCollectionSnapshot('units', user.companyId);
    if (snap) {
      setUnits(deduplicateByName(snap));
    }
  }, [user?.companyId]);

  useCacheSync(user?.companyId, ['units'], syncUnitsFromCache);

  async function fetchUnits() {
    if (!user?.companyId) return;
    setLoading(true);
    try {
      const data = await erpService.getUnits(user.companyId);
      setUnits(deduplicateByName(data || []));
    } catch (err: any) {
      console.error('Error fetching units:', err);
      showNotification(err.message || t('unitsWb.loadError'), 'error');
    } finally {
      setLoading(false);
    }
  }

  const filteredUnits = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = units.filter((u) => {
      const dec = Math.max(0, Number(u.decimal_places) || 0);
      if (decimalFilter === 'integer' && dec !== 0) return false;
      if (decimalFilter === 'decimal' && dec === 0) return false;
      if (!q) return true;
      return (
        String(u.name || '').toLowerCase().includes(q) ||
        String(u.formal_name || '').toLowerCase().includes(q)
      );
    });

    if (sortOrder === 'az') {
      return [...filtered].sort((a, b) =>
        String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' })
      );
    }
    if (sortOrder === 'za') {
      return [...filtered].sort((a, b) =>
        String(b.name || '').localeCompare(String(a.name || ''), undefined, { sensitivity: 'base' })
      );
    }
    if (sortOrder === 'decimals_desc') {
      return [...filtered].sort((a, b) => (Number(b.decimal_places) || 0) - (Number(a.decimal_places) || 0));
    }
    return filtered;
  }, [units, searchTerm, decimalFilter, sortOrder]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !user?.companyId) return;

    setSaving(true);
    try {
      if (!editingUnit && !isUnlimitedLimit('units')) {
        const count = await erpService.getCollectionCount('units', user.companyId);
        if (!checkLimit('units', count)) {
          setSaving(false);
          return;
        }
      }

      const unitData = {
        name: name.trim(),
        formal_name: formalName.trim(),
        decimal_places: Math.max(0, Math.min(6, Number(decimalPlaces) || 0)),
      };

      if (editingUnit) {
        await erpService.updateUnit(editingUnit.id, unitData, user.companyId);
      } else {
        await erpService.createUnit(user.companyId, unitData);
      }

      showNotification(editingUnit ? t('common.updateSuccess') : t('common.createSuccess'));
      closeFormModal();
      syncUnitsFromCache();
    } catch (err: any) {
      console.error('Error saving unit:', err);
      showNotification(err.message || t('unitsWb.saveError'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const resetForm = () => {
    setName('');
    setFormalName('');
    setDecimalPlaces(0);
    setEditingUnit(null);
  };

  const handleConfirmDelete = useCallback(async () => {
    if (!pendingDeleteUnit || !user?.companyId) return;
    setDeleting(true);
    try {
      // Check if unit is in use by any item
      const items = await erpService.getItems(user.companyId);
      const isInUse = items.some((item) => item.unit_id === pendingDeleteUnit.id);

      if (isInUse) {
        throw new Error(t('unitsWb.inUseError'));
      }

      await erpService.deleteUnit(pendingDeleteUnit.id, user.companyId);
      if (editingUnit?.id === pendingDeleteUnit.id) {
        closeFormModal();
      }
      setPendingDeleteUnit(null);
      showNotification(t('common.deleteSuccess'));
      syncUnitsFromCache();
    } catch (err: any) {
      console.error('Error deleting unit:', err);
      showNotification(err.message || t('unitsWb.deleteError'), 'error');
    } finally {
      setDeleting(false);
    }
  }, [pendingDeleteUnit, user?.companyId, editingUnit?.id, closeFormModal, showNotification, syncUnitsFromCache, t]);

  useEffect(() => {
    if (!pendingDeleteUnit) return;
    const raf = requestAnimationFrame(() => {
      deleteConfirmBtnRef.current?.focus({ preventScroll: true });
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !deleting) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === 'BUTTON' && document.activeElement?.getAttribute('data-confirm-cancel') === 'true') {
          return;
        }
        e.preventDefault();
        handleConfirmDelete();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pendingDeleteUnit, deleting, handleConfirmDelete]);

  const buildUnitExportMeta = () => {
    const title = t('unitsWb.title');
    const subtitle = t('unitsWb.recordsCount', { count: filteredUnits.length });
    return {
      title,
      subtitle,
      fileName: 'Units_Directory',
      sheetName: 'Units',
      columns: [
        { label: '#', align: 'center' as const, width: '10%' },
        { label: t('unitsWb.colSymbol'), align: 'left' as const, width: '25%' },
        { label: t('unitsWb.colFormalName'), align: 'left' as const, width: '35%' },
        { label: t('unitsWb.colDecimalPlaces'), align: 'center' as const, width: '15%' },
        { label: t('unitsWb.colPrecisionExample'), align: 'right' as const, width: '15%' },
      ],
      rows: filteredUnits.map((u, idx) => {
        const dec = Math.max(0, Number(u.decimal_places) || 0);
        const preview = `${dec === 0 ? '100' : `100.${'0'.repeat(Math.min(6, dec))}`} ${u.name || ''}`;
        return {
          cells: [
            String(idx + 1),
            String(u.name || ''),
            String(u.formal_name || '—'),
            String(dec),
            preview,
          ],
          excelRow: {
            '#': idx + 1,
            [t('unitsWb.colSymbol')]: u.name || '',
            [t('unitsWb.colFormalName')]: u.formal_name || '',
            [t('unitsWb.colDecimalPlaces')]: dec,
            [t('unitsWb.colPrecisionExample')]: preview,
          },
        };
      }),
    };
  };

  const buildUnitPrintHtml = () => {
    const meta = buildUnitExportMeta();
    return buildReportPrintHtml({
      title: meta.title,
      subtitle: meta.subtitle,
      settings,
      company,
      sections: [
        {
          columns: meta.columns,
          rows: meta.rows.map((r) => ({ cells: r.cells })),
        },
      ],
    });
  };

  const handleExportExcel = () => {
    const meta = buildUnitExportMeta();
    exportStructuredExcel({
      fileName: meta.fileName,
      sheetName: meta.sheetName,
      title: meta.title,
      subtitle: meta.subtitle,
      headers: meta.columns.map((c) => c.label),
      rows: meta.rows.map((r) => r.excelRow),
      settings,
      company,
    });
  };

  const handlePrint = () => {
    executePrint(buildUnitPrintHtml());
  };

  const handleDownloadPDF = () => {
    const meta = buildUnitExportMeta();
    printToPDF({
      title: meta.title,
      subtitle: meta.subtitle,
      fileName: meta.fileName,
      htmlContent: buildUnitPrintHtml(),
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    const meta = buildUnitExportMeta();
    shareReportViaEmail({
      title: meta.title,
      subtitle: meta.subtitle,
      settings,
      company,
      summaryLines: [
        t('alterWb.emailTotalRows', { count: meta.rows.length }),
        '',
        ...meta.rows.slice(0, 15).map((r) => `- ${r.cells.slice(1).join(' | ')}`),
        ...(meta.rows.length > 15 ? [t('alterWb.emailMoreRows', { count: meta.rows.length - 15 })] : []),
      ],
    });
  };

  return (
    <>
      {isWorkbenchMode ? (
        <UnitWorkbench
          units={units}
          filteredUnits={filteredUnits}
          loading={loading}
          searchQuery={searchTerm}
          onSearchChange={setSearchTerm}
          decimalFilter={decimalFilter}
          onDecimalFilterChange={setDecimalFilter}
          sortOrder={sortOrder}
          onSortOrderChange={setSortOrder}
          onCreateNew={openCreateModal}
          onEditUnit={openEditModal}
          onDeleteUnit={(u) => setPendingDeleteUnit(u)}
          onRefresh={fetchUnits}
          onResetFilters={() => {
            setSearchTerm('');
            setDecimalFilter('all');
            setSortOrder('default');
          }}
          onExportExcel={handleExportExcel}
          onPrint={handlePrint}
          onDownloadPDF={handleDownloadPDF}
          onEmailReport={handleEmailReport}
          isModalOpen={isModalOpen || Boolean(pendingDeleteUnit)}
        />
      ) : (
        <div className="h-[calc(100dvh-3.5rem)] flex flex-col overflow-hidden bg-background transition-colors">
          <div className="shrink-0 p-4 lg:px-6 lg:pt-6 pb-4 border-b border-border bg-background/95 backdrop-blur-md z-20 space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <EditableHeader
                pageId="units_master"
                defaultTitle={t('unitsWb.title')}
                defaultSubtitle={t('unitsWb.subtitle')}
              />
              <button
                onClick={() => {
                  resetForm();
                  setIsModalOpen(true);
                }}
                className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:bg-primary/90 transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" /> {t('unitsWb.addUnit')}
              </button>
            </div>

            {/* Search & Count Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={t('unitsWb.searchPlaceholder')}
                  className="w-full h-9 pl-8 pr-8 rounded-lg border border-border bg-card text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary transition-colors"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                    aria-label={t('common.clear')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <span className="text-xs font-mono text-muted-foreground">
                {t('unitsWb.recordsCount', { count: filteredUnits.length })}
              </span>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-4 lg:p-6">
            {loading && units.length === 0 ? (
              <SkeletonLoader type="cards" pageKey="inventory" isFullPage={false} />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {filteredUnits.map((u) => (
                  <div key={u.id} className="bg-card border border-border rounded-xl p-4 flex justify-between items-start hover:border-primary/40 transition-colors group shadow-[var(--shadow-surface)]">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="p-2 bg-primary/10 text-primary rounded-lg shrink-0">
                        <Ruler className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-foreground uppercase tracking-tight truncate">{u.name}</h3>
                        <p className="text-[11px] text-muted-foreground mt-0.5 truncate">{u.formal_name || t('unitsWb.noFormalName')}</p>
                        <div className="flex items-center gap-1 mt-2 text-[10px] text-muted-foreground">
                          <Hash className="w-2.5 h-2.5" /> {t('unitsWb.decimalsPrefix')} {u.decimal_places || 0}
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingUnit(u);
                          setName(u.name);
                          setFormalName(u.formal_name || '');
                          setDecimalPlaces(u.decimal_places || 0);
                          setIsModalOpen(true);
                        }}
                        className="p-1.5 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                        aria-label={t('unitsWb.editUnit')}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteUnit(u)}
                        className="p-1.5 text-muted-foreground hover:text-rose-500 transition-colors cursor-pointer"
                        aria-label={t('common.delete')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                {filteredUnits.length === 0 && (
                  <div className="col-span-full py-20 text-center border border-dashed border-border rounded-xl text-muted-foreground uppercase text-[11px] tracking-widest">
                    {searchTerm.trim() ? t('unitsWb.emptyFiltered') : t('unitsWb.emptyState')}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Unit Modal */}
      <EnterpriseModal
        isOpen={isModalOpen}
        onClose={closeFormModal}
        title={editingUnit ? t('unitsWb.editUnit') : t('unitsWb.addUnit')}
        icon={<Ruler className="w-4 h-4" />}
        size="md"
        footer={
          <div className="flex justify-end gap-3 w-full">
            <button
              type="button"
              data-modal-cancel="true"
              onClick={closeFormModal}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="unit-form"
              disabled={saving || !name.trim()}
              className="px-6 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:bg-primary/90 transition-all disabled:opacity-50 flex items-center gap-2 cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {editingUnit ? t('unitsWb.updateUnit') : t('unitsWb.saveUnit')}
            </button>
          </div>
        }
      >
        <form id="unit-form" onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('unitsWb.symbolLabel')}</label>
            <input
              autoFocus
              type="text"
              required
              value={name || ''}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
              placeholder={t('unitsWb.symbolPlaceholder')}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('unitsWb.formalNameLabel')}</label>
            <input
              type="text"
              value={formalName || ''}
              onChange={(e) => setFormalName(e.target.value)}
              className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
              placeholder={t('alterWb.formalNamePlaceholder')}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('unitsWb.decimalPlacesLabel')}</label>
            <input
              type="number"
              min="0"
              max="4"
              value={decimalPlaces}
              onChange={(e) => setDecimalPlaces(Number(e.target.value))}
              className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors tabular-nums"
            />
          </div>
        </form>
      </EnterpriseModal>

      {/* Delete Confirmation Modal */}
      <EnterpriseModal
        isOpen={Boolean(pendingDeleteUnit)}
        onClose={() => {
          if (!deleting) setPendingDeleteUnit(null);
        }}
        title={t('unitsWb.deleteConfirmTitle')}
        icon={<AlertTriangle className="w-4 h-4 text-rose-500" />}
        size="md"
        footer={
          <div className="flex items-center justify-end gap-2.5 w-full">
            <button
              type="button"
              data-modal-cancel="true"
              data-confirm-cancel="true"
              onClick={() => setPendingDeleteUnit(null)}
              disabled={deleting}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              ref={deleteConfirmBtnRef}
              type="button"
              onClick={handleConfirmDelete}
              disabled={deleting}
              className="px-5 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold uppercase tracking-wider hover:bg-rose-700 transition-colors disabled:opacity-50 flex items-center gap-2 cursor-pointer"
            >
              {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {t('common.delete')}
            </button>
          </div>
        }
      >
        <p className="text-sm text-foreground leading-relaxed">
          {t('unitsWb.deleteConfirmBody', { name: pendingDeleteUnit?.name || '' })}
        </p>
      </EnterpriseModal>
    </>
  );
}
