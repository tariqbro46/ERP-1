import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Plus, Trash2, Edit2, Loader2, MapPin, User, Phone, AlertTriangle } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { erpService, deduplicateByName } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useNotification } from '../contexts/NotificationContext';
import { useSettings } from '../contexts/SettingsContext';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { SkeletonLoader } from './SkeletonLoader';
import { GodownContactFilter, GodownWorkbench } from './inventory/GodownWorkbench';
import { isVisibleFocusableElement } from './voucher/types';
import { buildReportPrintHtml, executePrint } from '../utils/printUtils';
import { printToPDF } from '../utils/pdfExportService';
import { exportStructuredExcel, shareReportViaEmail } from '../utils/exportUtils';

import { useSubscription } from '../hooks/useSubscription';
import { useCacheSync } from '../hooks/useCacheSync';

export function GodownMaster() {
  const { user, company } = useAuth();
  const { t } = useLanguage();
  const { checkLimit, isUnlimitedLimit } = useSubscription();
  const settings = useSettings();
  const isWorkbenchMode =
    settings.itemPageUiStyle === 'workbench' || settings.alterPageUiStyle === 'workbench';

  const [godowns, setGodowns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGodown, setEditingGodown] = useState<any>(null);
  const [pendingDeleteGodown, setPendingDeleteGodown] = useState<any>(null);
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [description, setDescription] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [contactFilter, setContactFilter] = useState<GodownContactFilter>('all');

  const { showNotification } = useNotification();
  const [searchParams, setSearchParams] = useSearchParams();
  const deleteConfirmBtnRef = useRef<HTMLButtonElement>(null);
  const handledQueryRef = useRef<string | null>(null);

  const openCreateModal = useCallback(() => {
    setEditingGodown(null);
    setName('');
    setLocation('');
    setContactPerson('');
    setPhoneNumber('');
    setDescription('');
    setIsModalOpen(true);
  }, []);

  const openEditModal = useCallback((g: any) => {
    setEditingGodown(g);
    setName(g.name || '');
    setLocation(g.location || '');
    setContactPerson(g.contact_person || '');
    setPhoneNumber(g.phone_number || '');
    setDescription(g.description || '');
    setIsModalOpen(true);
  }, []);

  const closeFormModal = useCallback(() => {
    setIsModalOpen(false);
    setEditingGodown(null);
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

    if (editId && godowns.length > 0) {
      const target = godowns.find((g) => g.id === editId);
      if (target) {
        handledQueryRef.current = queryKey;
        openEditModal(target);
        setSearchParams({}, { replace: true });
      }
    }
  }, [searchParams, godowns, openCreateModal, openEditModal, setSearchParams]);

  useEffect(() => {
    fetchGodowns();
  }, [user?.companyId]);

  const syncGodownsFromCache = useCallback(() => {
    if (!user?.companyId) return;
    const snap = erpService.getCachedCollectionSnapshot('godowns', user.companyId);
    if (snap) {
      setGodowns(deduplicateByName(snap));
    }
  }, [user?.companyId]);

  useCacheSync(user?.companyId, ['godowns'], syncGodownsFromCache);

  async function fetchGodowns() {
    if (!user?.companyId) return;
    setLoading(true);
    try {
      const data = await erpService.getGodowns(user.companyId);
      setGodowns(data);
    } catch (err: any) {
      console.error('Error fetching godowns:', err);
      showNotification(err.message || t('godown.loadError'), 'error');
    } finally {
      setLoading(false);
    }
  }

  const handleModalFieldEnter = useCallback((e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = (e.currentTarget as HTMLElement) || (e.target as HTMLElement | null);
    if (!target || target.tagName === 'TEXTAREA') return;
    const modalScope = target.closest('[data-enterprise-modal="true"]') as HTMLElement | null;
    if (!modalScope) return;
    e.preventDefault();
    e.stopPropagation();

    const focusables = Array.from(
      modalScope.querySelectorAll<HTMLElement>(
        'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button[type="submit"]:not([disabled])'
      )
    ).filter(
      (el) =>
        isVisibleFocusableElement(el) &&
        el.getAttribute('aria-label') !== 'Close modal' &&
        el.dataset.modalCancel !== 'true'
    );

    const idx = focusables.indexOf(target);
    if (idx === -1 || focusables.length === 0) return;

    const nextEl = focusables[(idx + 1) % focusables.length];
    nextEl?.focus();
    if (
      nextEl instanceof HTMLInputElement &&
      nextEl.type === 'text' &&
      nextEl.dataset.segmentedDate !== 'true'
    ) {
      nextEl.select();
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !user?.companyId) return;

    setSaving(true);
    try {
      if (!editingGodown && !isUnlimitedLimit('godowns')) {
        const count = await erpService.getCollectionCount('godowns', user.companyId);
        if (!checkLimit('godowns', count)) {
          setSaving(false);
          return;
        }
      }

      const payload = {
        name: name.trim(),
        location: location.trim(),
        contact_person: contactPerson.trim(),
        phone_number: phoneNumber.trim(),
        description: description.trim(),
      };

      if (editingGodown) {
        await erpService.updateGodown(editingGodown.id, payload, user.companyId);
      } else {
        await erpService.createGodown(user.companyId, payload);
      }
      showNotification(editingGodown ? t('godown.updateSuccess') : t('godown.saveSuccess'));
      closeFormModal();
      setName('');
      setLocation('');
      setContactPerson('');
      setPhoneNumber('');
      setDescription('');
      syncGodownsFromCache();
    } catch (err: any) {
      console.error('Error saving godown:', err);
      showNotification(err.message || t('godown.saveError'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = useCallback(async () => {
    if (!pendingDeleteGodown || !user?.companyId) return;
    setDeleting(true);
    try {
      await erpService.deleteGodown(pendingDeleteGodown.id, user.companyId);
      if (editingGodown?.id === pendingDeleteGodown.id) {
        closeFormModal();
      }
      setPendingDeleteGodown(null);
      showNotification(t('godown.deleteSuccess'));
      syncGodownsFromCache();
    } catch (err: any) {
      console.error('Error deleting godown:', err);
      showNotification(err.message || t('godown.deleteError'), 'error');
    } finally {
      setDeleting(false);
    }
  }, [pendingDeleteGodown, user?.companyId, editingGodown?.id, closeFormModal, showNotification, t, syncGodownsFromCache]);

  useEffect(() => {
    if (!pendingDeleteGodown) return;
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
  }, [pendingDeleteGodown, deleting, handleConfirmDelete]);

  const filteredGodowns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return godowns.filter((g) => {
      const hasContact = Boolean(String(g.contact_person || '').trim() || String(g.phone_number || '').trim());
      if (contactFilter === 'with_contact' && !hasContact) return false;
      if (contactFilter === 'no_contact' && hasContact) return false;
      if (!q) return true;
      return (
        String(g.name || '').toLowerCase().includes(q) ||
        String(g.location || '').toLowerCase().includes(q) ||
        String(g.contact_person || '').toLowerCase().includes(q) ||
        String(g.phone_number || '').toLowerCase().includes(q) ||
        String(g.description || '').toLowerCase().includes(q)
      );
    });
  }, [godowns, searchQuery, contactFilter]);

  const buildGodownExportMeta = () => {
    const title = t('godown.title');
    const subtitle = t('godown.recordsCount', { count: filteredGodowns.length });
    return {
      title,
      subtitle,
      fileName: 'Godowns_Directory',
      sheetName: 'Godowns',
      columns: [
        { label: '#', align: 'center' as const, width: '7%' },
        { label: t('godown.name'), align: 'left' as const, width: '22%' },
        { label: t('godown.location'), align: 'left' as const, width: '21%' },
        { label: t('godown.contactPerson'), align: 'left' as const, width: '16%' },
        { label: t('godown.phoneNumber'), align: 'left' as const, width: '14%' },
        { label: t('godown.description'), align: 'left' as const, width: '20%' },
      ],
      rows: filteredGodowns.map((g, idx) => ({
        cells: [
          String(idx + 1),
          String(g.name || ''),
          String(g.location || '—'),
          String(g.contact_person || '—'),
          String(g.phone_number || '—'),
          String(g.description || '—'),
        ],
        excelRow: {
          '#': idx + 1,
          [t('godown.name')]: g.name || '',
          [t('godown.location')]: g.location || '',
          [t('godown.contactPerson')]: g.contact_person || '',
          [t('godown.phoneNumber')]: g.phone_number || '',
          [t('godown.description')]: g.description || '',
        },
      })),
    };
  };

  const buildGodownPrintHtml = () => {
    const meta = buildGodownExportMeta();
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
    const meta = buildGodownExportMeta();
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
    executePrint(buildGodownPrintHtml());
  };

  const handleDownloadPDF = () => {
    const meta = buildGodownExportMeta();
    printToPDF({
      title: meta.title,
      subtitle: meta.subtitle,
      fileName: meta.fileName,
      htmlContent: buildGodownPrintHtml(),
      settings,
      company,
    });
  };

  const handleEmailReport = () => {
    const meta = buildGodownExportMeta();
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
        <GodownWorkbench
          godowns={godowns}
          filteredGodowns={filteredGodowns}
          loading={loading}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          contactFilter={contactFilter}
          onContactFilterChange={setContactFilter}
          onCreateNew={openCreateModal}
          onEditGodown={openEditModal}
          onDeleteGodown={(g) => setPendingDeleteGodown(g)}
          onRefresh={fetchGodowns}
          onResetFilters={() => {
            setSearchQuery('');
            setContactFilter('all');
          }}
          onExportExcel={handleExportExcel}
          onPrint={handlePrint}
          onDownloadPDF={handleDownloadPDF}
          onEmailReport={handleEmailReport}
          isModalOpen={isModalOpen || Boolean(pendingDeleteGodown)}
        />
      ) : (
        <div className="h-[calc(100dvh-3.5rem)] flex flex-col overflow-hidden bg-background transition-colors">
          <div className="shrink-0 p-4 lg:px-6 lg:pt-6 pb-4 border-b border-border bg-background/95 backdrop-blur-md z-20">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
              <h1 className="text-xl lg:text-2xl font-bold text-foreground uppercase tracking-tight">{t('godown.title')}</h1>
              <button
                onClick={openCreateModal}
                className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:bg-primary/90 transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap shadow-xs"
              >
                <Plus className="w-3.5 h-3.5" /> {t('godown.add')}
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-4 lg:p-6">
            {loading && godowns.length === 0 ? (
              <SkeletonLoader type="cards" pageKey="inventory" isFullPage={false} />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {godowns.map((g) => (
                  <div key={g.id} className="bg-card border border-border rounded-xl p-4 flex justify-between items-start hover:border-primary/40 transition-colors group shadow-[var(--shadow-surface)]">
                    <div className="flex items-start gap-3">
                      <div className="p-2 bg-primary/10 text-primary rounded-lg">
                        <MapPin className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-foreground uppercase tracking-tight">{g.name}</h3>
                        {g.location && (
                          <p className="text-[10px] text-gray-500 mt-0.5 flex items-center gap-1">
                            <MapPin className="w-2 h-2" /> {g.location}
                          </p>
                        )}
                        <div className="flex gap-3 mt-2">
                          {g.contact_person && (
                            <p className="text-[9px] text-gray-400 flex items-center gap-1">
                              <User className="w-2 h-2" /> {g.contact_person}
                            </p>
                          )}
                          {g.phone_number && (
                            <p className="text-[9px] text-gray-400 flex items-center gap-1">
                              <Phone className="w-2 h-2" /> {g.phone_number}
                            </p>
                          )}
                        </div>
                        <p className="text-[10px] text-gray-500 mt-2 italic">{g.description || t('godown.noDescription')}</p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(g)}
                        aria-label={`${t('common.edit')} ${g.name}`}
                        className="p-1.5 text-gray-400 hover:text-foreground transition-colors cursor-pointer"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteGodown(g)}
                        aria-label={`${t('common.delete')} ${g.name}`}
                        className="p-1.5 text-gray-400 hover:text-rose-500 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
                {godowns.length === 0 && (
                  <div className="col-span-full py-20 text-center border border-dashed border-border text-gray-500 uppercase text-[10px] tracking-widest">
                    {t('godown.noGodowns')}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Godown Modal */}
      <EnterpriseModal
        isOpen={isModalOpen}
        onClose={closeFormModal}
        title={editingGodown ? t('godown.edit') : t('godown.add')}
        icon={<MapPin className="w-4 h-4" />}
        size="md"
        footer={
          <div className="flex items-center justify-between gap-3 w-full">
            <div>
              {editingGodown && (
                <button
                  type="button"
                  data-modal-cancel="true"
                  onClick={() => setPendingDeleteGodown(editingGodown)}
                  className="px-3.5 py-2 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-600 hover:text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {t('common.delete')}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5">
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
                form="godown-form"
                disabled={saving || !name.trim()}
                className="px-6 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:bg-primary/90 transition-all disabled:opacity-50 flex items-center gap-2 cursor-pointer"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {editingGodown ? t('common.update') : t('common.save')}
              </button>
            </div>
          </div>
        }
      >
        <form id="godown-form" onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('godown.name')}</label>
            <input
              autoFocus
              type="text"
              required
              value={name || ''}
              onKeyDown={handleModalFieldEnter}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
              placeholder={t('godown.namePlaceholder')}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('godown.location')}</label>
            <input
              type="text"
              value={location || ''}
              onKeyDown={handleModalFieldEnter}
              onChange={(e) => setLocation(e.target.value)}
              className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
              placeholder={t('godown.locationPlaceholder')}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('godown.contactPerson')}</label>
              <input
                type="text"
                value={contactPerson || ''}
                onKeyDown={handleModalFieldEnter}
                onChange={(e) => setContactPerson(e.target.value)}
                className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors"
                placeholder={t('godown.contactPersonPlaceholder')}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('godown.phoneNumber')}</label>
              <input
                type="text"
                value={phoneNumber || ''}
                onKeyDown={handleModalFieldEnter}
                onChange={(e) => setPhoneNumber(e.target.value)}
                className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors tabular-nums"
                placeholder={t('godown.phonePlaceholder')}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">{t('godown.description')}</label>
            <textarea
              value={description || ''}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 transition-colors h-24 resize-none"
              placeholder={t('godown.descriptionPlaceholder')}
            />
          </div>
        </form>
      </EnterpriseModal>

      {/* Delete Confirmation Modal */}
      <EnterpriseModal
        isOpen={Boolean(pendingDeleteGodown)}
        onClose={() => !deleting && setPendingDeleteGodown(null)}
        title={t('common.confirmDeletion')}
        subtitle={t('common.cannotUndone')}
        icon={<AlertTriangle className="w-4 h-4 text-rose-500" />}
        size="md"
        footer={
          <div className="flex justify-end gap-3 w-full">
            <button
              type="button"
              data-confirm-cancel="true"
              disabled={deleting}
              onClick={() => setPendingDeleteGodown(null)}
              className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              ref={deleteConfirmBtnRef}
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="flex items-center gap-2 px-5 py-2 rounded-lg bg-rose-600 text-white text-xs font-bold uppercase tracking-wider hover:bg-rose-500 transition-all disabled:opacity-50 cursor-pointer"
            >
              {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              {t('common.confirmDelete')}
            </button>
          </div>
        }
      >
        <p className="text-sm text-foreground leading-relaxed">
          {t('godown.deleteConfirmText', { name: pendingDeleteGodown?.name || '' })}
        </p>
      </EnterpriseModal>
    </>
  );
}
