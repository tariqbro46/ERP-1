import React, { useEffect, useMemo, useRef, useState } from 'react';
import { erpService } from '../services/erpService';
import { useAuth } from '../contexts/AuthContext';
import { useNotification } from '../contexts/NotificationContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useSettings } from '../contexts/SettingsContext';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Building2,
  Check,
  Loader2,
  Pencil,
  Plus,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '../lib/utils';
import { EnterpriseModal } from './ui/EnterpriseModal';
import { ResilientImage } from './ImageNotFoundFrame';
import { CompanyWorkbench } from './companies/CompanyWorkbench';
import {
  CompanyConfigModal,
  CompanyUiConfig,
  DEFAULT_COMPANY_UI_CONFIG,
} from './companies/CompanyConfigModal';

const COMPANY_UI_STORAGE_KEY = 'tallyflow_companies_ui_config_v1';

export function CompanyManagement() {
  const { user, isAdmin, isFounder, isSuperAdmin } = useAuth();
  const { t } = useLanguage();
  const { companiesPageUiStyle = 'classic' } = useSettings();
  const { showNotification } = useNotification();
  const navigate = useNavigate();

  // Enforce admin role when accessing company switcher inside an active workspace
  // (preserves onboarding flow only when user has no companyId yet)
  const canManageCompanies = Boolean(!user?.companyId || isAdmin || isFounder || isSuperAdmin);

  const [companies, setCompanies] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [switching, setSwitching] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [pendingDeleteCompany, setPendingDeleteCompany] = useState<any | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isConfigOpen, setIsConfigOpen] = useState(false);

  const deleteConfirmBtnRef = useRef<HTMLButtonElement>(null);

  const [companyUiConfig, setCompanyUiConfig] = useState<CompanyUiConfig>(() => {
    try {
      const saved = localStorage.getItem(COMPANY_UI_STORAGE_KEY);
      if (saved) {
        return { ...DEFAULT_COMPANY_UI_CONFIG, ...JSON.parse(saved) };
      }
    } catch {}
    return DEFAULT_COMPANY_UI_CONFIG;
  });

  const [newCompany, setNewCompany] = useState({
    name: '',
    address: '',
    phone: '',
    email: '',
    logo_url: '',
  });

  const [editForm, setEditForm] = useState({
    name: '',
    address: '',
    phone: '',
    email: '',
    logo_url: '',
  });

  useEffect(() => {
    if (canManageCompanies) {
      fetchCompanies();
    } else {
      setLoading(false);
    }
  }, [user?.uid, canManageCompanies]);

  async function fetchCompanies() {
    if (!user?.uid) return;
    setLoading(true);
    try {
      const data = await erpService.getUserCompanies(user.uid);
      setCompanies(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Error fetching companies:', err);
    } finally {
      setLoading(false);
    }
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompany.name || !user?.uid) return;

    setCreating(true);
    try {
      await erpService.createCompany(user.uid, newCompany);
      showNotification(t('company.createSuccess'));
      setNewCompany({ name: '', address: '', phone: '', email: '', logo_url: '' });
      setIsCreateModalOpen(false);
      await fetchCompanies();
    } catch (err) {
      console.error('Error creating company:', err);
      showNotification(t('companyWb.createError'), 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleSwitch = async (companyId: string) => {
    if (!user?.uid || companyId === user.companyId) return;

    setSwitching(companyId);
    try {
      await erpService.switchCompany(user.uid, companyId);
      showNotification(t('company.switchSuccess'));
    } catch (err) {
      console.error('Error switching company:', err);
      showNotification(t('companyWb.switchError'), 'error');
    } finally {
      setSwitching(null);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId) return;

    setSwitching(editingId);
    try {
      await erpService.updateCompany(editingId, editForm);
      showNotification(t('company.updateSuccess'));
      setEditingId(null);
      await fetchCompanies();
    } catch (err) {
      console.error('Error updating company:', err);
      showNotification(t('companyWb.updateError'), 'error');
    } finally {
      setSwitching(null);
    }
  };

  const startEditing = (company: any) => {
    setEditingId(company.id);
    setEditForm({
      name: company.name || '',
      address: company.address || '',
      phone: company.phone || '',
      email: company.email || '',
      logo_url: company.logo_url || '',
    });
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>, isEdit: boolean) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 500 * 1024) {
        showNotification(t('companyWb.logoSizeError'), 'error');
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64 = reader.result as string;
        if (isEdit) {
          setEditForm((prev) => ({ ...prev, logo_url: base64 }));
        } else {
          setNewCompany((prev) => ({ ...prev, logo_url: base64 }));
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleConfirmDeleteCompany = async () => {
    if (!pendingDeleteCompany?.id) return;
    const companyId = pendingDeleteCompany.id;
    setDeleting(true);
    setSwitching(companyId);
    try {
      const res = await erpService.deleteCompany(companyId, {
        isFounder,
        actorUid: user?.uid || '',
      });
      setPendingDeleteCompany(null);
      showNotification(res?.archived ? t('companyWb.archiveSuccess') : t('company.deleteSuccess'));
      await fetchCompanies();
    } catch (err) {
      console.error('Error deleting/archiving company:', err);
      showNotification(t('companyWb.deleteError'), 'error');
    } finally {
      setDeleting(false);
      setSwitching(null);
    }
  };

  useEffect(() => {
    if (!pendingDeleteCompany) return;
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
        handleConfirmDeleteCompany();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pendingDeleteCompany, deleting]);

  const filteredCompanies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return companies.filter((c) => {
      const subStatus = String(c.subscriptionStatus || 'trial').toLowerCase();
      if (statusFilter === 'current' && c.id !== user?.companyId) return false;
      if (statusFilter === 'active' && subStatus !== 'active') return false;
      if (statusFilter === 'trial' && subStatus !== 'trial') return false;
      if (!q) return true;
      return (
        String(c.name || '').toLowerCase().includes(q) ||
        String(c.address || '').toLowerCase().includes(q) ||
        String(c.email || '').toLowerCase().includes(q) ||
        String(c.phone || '').toLowerCase().includes(q)
      );
    });
  }, [companies, searchQuery, statusFilter, user?.companyId]);

  const handleSaveCompanyConfig = (next: CompanyUiConfig) => {
    setCompanyUiConfig(next);
    try {
      localStorage.setItem(COMPANY_UI_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  };

  if (!canManageCompanies) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-card border border-border rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-foreground">{t('companyWb.accessDeniedTitle')}</h2>
          <p className="text-xs text-muted-foreground leading-relaxed">{t('companyWb.accessDeniedDesc')}</p>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="px-5 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors cursor-pointer"
          >
            {t('settingsWb.backToDashboard')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {companiesPageUiStyle === 'workbench' && user?.companyId ? (
        <CompanyWorkbench
          companies={companies}
          filteredCompanies={filteredCompanies}
          currentCompanyId={user?.companyId}
          isFounder={isFounder}
          loading={loading}
          switchingId={switching}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          statusFilter={statusFilter}
          onStatusFilterChange={setStatusFilter}
          uiConfig={companyUiConfig}
          onOpenConfig={() => setIsConfigOpen(true)}
          onRefresh={fetchCompanies}
          onOpenCreateModal={() => setIsCreateModalOpen(true)}
          onEditCompany={startEditing}
          onSwitchCompany={handleSwitch}
          onRequestDeleteCompany={(comp) => setPendingDeleteCompany(comp)}
        />
      ) : (
        <div className="flex flex-col min-h-full bg-background font-mono">
          {/* Sticky Header Section */}
          <div className="sticky top-0 bg-background border-b border-border shadow-sm px-4 lg:px-6 py-4 z-30">
            <div className="flex items-baseline gap-4">
              <h1 className="text-xl lg:text-2xl font-mono text-foreground uppercase tracking-tighter">
                {t('company.title')}
              </h1>
              <p className="text-[10px] text-gray-500 uppercase tracking-widest">{t('company.subtitle')}</p>
            </div>
          </div>

          <div className="p-4 lg:p-6 space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Create New Company */}
              <div className="bg-card border border-border p-6 space-y-6">
                <div className="flex items-center gap-2 text-foreground font-bold text-xs uppercase tracking-widest">
                  <Plus className="w-4 h-4" />
                  {t('company.create')}
                </div>
                <form onSubmit={handleCreate} className="space-y-4">
                  <div className="space-y-1">
                    <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">
                      {t('company.name')} *
                    </label>
                    <input
                      type="text"
                      required
                      value={newCompany.name}
                      onChange={(e) => setNewCompany({ ...newCompany, name: e.target.value })}
                      className="w-full bg-background border border-border text-foreground p-2 text-sm outline-none focus:border-foreground"
                      placeholder="e.g. Acme Corp"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">
                      {t('common.address')}
                    </label>
                    <textarea
                      value={newCompany.address}
                      onChange={(e) => setNewCompany({ ...newCompany, address: e.target.value })}
                      className="w-full bg-background border border-border text-foreground p-2 text-sm outline-none focus:border-foreground min-h-[80px]"
                      placeholder={t('common.address')}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">
                        {t('common.phone')}
                      </label>
                      <input
                        type="text"
                        value={newCompany.phone}
                        onChange={(e) => setNewCompany({ ...newCompany, phone: e.target.value })}
                        className="w-full bg-background border border-border text-foreground p-2 text-sm outline-none focus:border-foreground"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">
                        {t('auth.email')}
                      </label>
                      <input
                        type="email"
                        value={newCompany.email}
                        onChange={(e) => setNewCompany({ ...newCompany, email: e.target.value })}
                        className="w-full bg-background border border-border text-foreground p-2 text-sm outline-none focus:border-foreground"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[9px] text-gray-500 uppercase font-bold tracking-widest">
                      {t('company.logo')}
                    </label>
                    <div className="flex items-center gap-4">
                      <div className="w-16 h-16 border border-dashed border-border rounded-lg flex items-center justify-center bg-background overflow-hidden shrink-0">
                        <ResilientImage
                          src={newCompany.logo_url}
                          alt="Logo"
                          className="w-full h-full object-contain"
                          fallbackClassName="w-full h-full border-0 rounded-none"
                          compact
                        />
                      </div>
                      <label className="flex-1 cursor-pointer bg-foreground/5 border border-border hover:bg-foreground/10 transition-all p-2 text-center">
                        <span className="text-[9px] font-bold uppercase tracking-widest text-foreground">
                          {t('common.upload')} {t('company.logo')}
                        </span>
                        <input type="file" accept="image/*" onChange={(e) => handleLogoUpload(e, false)} className="hidden" />
                      </label>
                    </div>
                    <div className="mt-2">
                      <input
                        type="text"
                        value={newCompany.logo_url.startsWith('data:') ? '' : newCompany.logo_url}
                        onChange={(e) => setNewCompany((prev) => ({ ...prev, logo_url: e.target.value }))}
                        placeholder={t('companyWb.logoUrlLabel')}
                        className="w-full bg-background border border-border text-foreground p-2 text-[10px] outline-none focus:border-foreground"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={creating}
                    className="w-full bg-foreground text-background py-3 text-[10px] uppercase font-bold tracking-widest hover:bg-foreground/90 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {creating ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                    {t('companyWb.createAndSwitch')}
                  </button>
                </form>
              </div>

              {/* Switch Company */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-foreground font-bold text-xs uppercase tracking-widest px-2">
                  <Building2 className="w-4 h-4" />
                  {t('company.title')}
                </div>
                {loading ? (
                  <div className="flex justify-center py-10">
                    <Loader2 className="w-6 h-6 text-foreground animate-spin" />
                  </div>
                ) : (
                  <div className="space-y-3">
                    {companies.map((comp) => (
                      <div
                        key={comp.id}
                        className={cn(
                          'bg-card border p-4 flex items-center justify-between gap-3 group transition-all',
                          user?.companyId === comp.id ? 'border-foreground' : 'border-border hover:border-gray-500'
                        )}
                      >
                        <div className="flex items-center gap-4 min-w-0">
                          <div
                            className={cn(
                              'w-10 h-10 flex items-center justify-center rounded-full border overflow-hidden shrink-0',
                              user?.companyId === comp.id ? 'border-foreground' : 'border-border'
                            )}
                          >
                            {comp.logo_url ? (
                              <ResilientImage
                                src={comp.logo_url}
                                alt="Logo"
                                className="w-full h-full object-contain"
                                fallbackClassName="w-full h-full border-0 rounded-none"
                                compact
                              />
                            ) : (
                              <div
                                className={cn(
                                  'w-full h-full flex items-center justify-center',
                                  user?.companyId === comp.id ? 'bg-foreground text-background' : 'bg-background text-gray-500'
                                )}
                              >
                                <Building2 className="w-5 h-5" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-xs font-bold text-foreground uppercase tracking-wider truncate">
                              {comp.name}
                            </h3>
                            <div className="space-y-0.5">
                              <p className="text-[9px] text-gray-500 uppercase tracking-widest truncate">
                                {comp.address || t('companyWb.noAddress')}
                              </p>
                              {(comp.phone || comp.email) && (
                                <p className="text-[8px] text-gray-400 uppercase tracking-widest truncate">
                                  {comp.phone} {comp.phone && comp.email && '•'} {comp.email}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {user?.companyId === comp.id && (
                            <div className="flex items-center gap-1 text-emerald-500 text-[8px] font-bold uppercase tracking-widest mr-1">
                              <Check className="w-3 h-3" />
                              {t('company.current')}
                            </div>
                          )}
                          {!editingId && (
                            <>
                              <button
                                type="button"
                                onClick={() => startEditing(comp)}
                                disabled={Boolean(switching)}
                                className="px-2 py-1 border border-border rounded text-muted-foreground hover:text-foreground hover:bg-muted text-[9px] uppercase font-bold tracking-wider inline-flex items-center gap-1 transition-colors cursor-pointer"
                                title={t('companyWb.editModalTitle')}
                              >
                                <Pencil className="w-3 h-3" />
                                <span>{t('companyWb.editAction')}</span>
                              </button>
                              {user?.companyId !== comp.id && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setPendingDeleteCompany(comp)}
                                    disabled={Boolean(switching)}
                                    className="px-2 py-1 border border-rose-500/30 rounded text-rose-500 hover:bg-rose-500/10 text-[9px] uppercase font-bold tracking-wider inline-flex items-center gap-1 transition-colors cursor-pointer"
                                    title={isFounder ? t('companyWb.deleteAction') : t('companyWb.archiveAction')}
                                  >
                                    {isFounder ? <Trash2 className="w-3 h-3" /> : <Archive className="w-3 h-3" />}
                                    <span>{isFounder ? t('companyWb.deleteAction') : t('companyWb.archiveAction')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSwitch(comp.id)}
                                    disabled={Boolean(switching)}
                                    className="px-2.5 py-1 border border-border rounded text-[9px] uppercase font-bold tracking-widest text-foreground hover:bg-foreground hover:text-background flex items-center gap-1 transition-colors cursor-pointer"
                                  >
                                    {switching === comp.id ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <ArrowRight className="w-3 h-3" />
                                    )}
                                    {t('companyWb.switchAction')}
                                  </button>
                                </>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    ))}

                    {companies.length === 0 && (
                      <div className="text-center py-10 border border-dashed border-border text-gray-500 text-[10px] uppercase tracking-widest">
                        {t('company.noCompanies')}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Workbench Config Modal */}
      <CompanyConfigModal
        isOpen={isConfigOpen}
        onClose={() => setIsConfigOpen(false)}
        config={companyUiConfig}
        onSave={handleSaveCompanyConfig}
      />

      {/* Create Company EnterpriseModal */}
      <EnterpriseModal
        isOpen={isCreateModalOpen}
        onClose={() => !creating && setIsCreateModalOpen(false)}
        title={t('companyWb.createModalTitle')}
        subtitle={t('companyWb.createModalSubtitle')}
        icon={<Building2 className="w-5 h-5" />}
        size="lg"
        footer={
          <div className="flex items-center justify-end gap-3 w-full">
            <button
              type="button"
              onClick={() => setIsCreateModalOpen(false)}
              disabled={creating}
              className="px-4 py-2 border border-border rounded-lg text-xs font-semibold text-foreground hover:bg-muted transition-colors whitespace-nowrap cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="create-company-enterprise-form"
              disabled={creating}
              className="px-5 py-2 bg-primary text-primary-foreground rounded-lg text-xs font-semibold hover:opacity-90 transition-opacity flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-60 cursor-pointer"
            >
              {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              {t('companyWb.createAndSwitch')}
            </button>
          </div>
        }
      >
        <form id="create-company-enterprise-form" onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wider block">
                {t('company.name')} *
              </label>
              <input
                type="text"
                required
                value={newCompany.name}
                onChange={(e) => setNewCompany({ ...newCompany, name: e.target.value })}
                placeholder="e.g. Acme Corp"
                className="w-full bg-background border border-border rounded-lg text-foreground px-3.5 py-2.5 text-sm outline-none focus:border-primary"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wider block">
                  {t('common.phone')}
                </label>
                <input
                  type="text"
                  value={newCompany.phone}
                  onChange={(e) => setNewCompany({ ...newCompany, phone: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3.5 py-2.5 text-sm outline-none focus:border-primary"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wider block">
                  {t('auth.email')}
                </label>
                <input
                  type="email"
                  value={newCompany.email}
                  onChange={(e) => setNewCompany({ ...newCompany, email: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3.5 py-2.5 text-sm outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wider block">
                {t('common.address')}
              </label>
              <textarea
                value={newCompany.address}
                onChange={(e) => setNewCompany({ ...newCompany, address: e.target.value })}
                className="w-full bg-background border border-border rounded-lg text-foreground px-3.5 py-2.5 text-sm outline-none focus:border-primary min-h-[96px]"
              />
            </div>
          </div>

          <div className="space-y-4">
            <div className="p-4 rounded-xl border border-border bg-muted/30 space-y-3">
              <label className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wider block">
                {t('company.logo')}
              </label>
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-xl border border-dashed border-border flex items-center justify-center bg-background overflow-hidden shrink-0">
                  <ResilientImage
                    src={newCompany.logo_url}
                    alt="Logo"
                    className="w-full h-full object-contain"
                    fallbackClassName="w-full h-full border-0 rounded-none"
                    compact
                  />
                </div>
                <label className="flex-1 cursor-pointer bg-background border border-border hover:bg-muted rounded-lg transition-all px-3.5 py-2.5 text-center flex items-center justify-center gap-2">
                  <Upload className="w-3.5 h-3.5 text-muted-foreground" />
                  <span className="text-xs font-semibold text-foreground">{t('companyWb.logoUploadLabel')}</span>
                  <input type="file" accept="image/*" onChange={(e) => handleLogoUpload(e, false)} className="hidden" />
                </label>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-muted-foreground font-medium block">
                  {t('companyWb.logoUrlLabel')}
                </label>
                <input
                  type="text"
                  value={newCompany.logo_url.startsWith('data:') ? '' : newCompany.logo_url}
                  onChange={(e) => setNewCompany((prev) => ({ ...prev, logo_url: e.target.value }))}
                  placeholder="https://example.com/logo.png"
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2 text-xs outline-none focus:border-primary"
                />
              </div>
            </div>
          </div>
        </form>
      </EnterpriseModal>

      {/* Edit Company EnterpriseModal */}
      <EnterpriseModal
        isOpen={Boolean(editingId)}
        onClose={() => setEditingId(null)}
        title={t('companyWb.editModalTitle')}
        subtitle={t('companyWb.editModalSubtitle')}
        icon={<Building2 className="w-5 h-5" />}
        size="lg"
        footer={
          <div className="flex items-center justify-end gap-3 w-full">
            <button
              type="button"
              onClick={() => setEditingId(null)}
              className="px-4 py-2 border border-border rounded-lg text-xs font-semibold text-foreground hover:bg-muted transition-colors whitespace-nowrap cursor-pointer"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="edit-company-enterprise-form"
              disabled={Boolean(switching)}
              className="px-5 py-2 bg-primary text-primary-foreground rounded-lg text-xs font-semibold hover:opacity-90 transition-opacity flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-60 cursor-pointer"
            >
              {switching === editingId ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              {t('companyWb.saveChanges')}
            </button>
          </div>
        }
      >
        <form id="edit-company-enterprise-form" onSubmit={handleUpdate} className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wider block">
                {t('company.name')}
              </label>
              <input
                type="text"
                required
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                className="w-full bg-background border border-border rounded-lg text-foreground px-3.5 py-2.5 text-sm outline-none focus:border-primary"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wider block">
                  {t('common.phone')}
                </label>
                <input
                  type="text"
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3.5 py-2.5 text-sm outline-none focus:border-primary"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wider block">
                  {t('auth.email')}
                </label>
                <input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3.5 py-2.5 text-sm outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wider block">
                {t('common.address')}
              </label>
              <textarea
                value={editForm.address}
                onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                className="w-full bg-background border border-border rounded-lg text-foreground px-3.5 py-2.5 text-sm outline-none focus:border-primary min-h-[96px]"
              />
            </div>
          </div>

          <div className="space-y-4">
            <div className="p-4 rounded-xl border border-border bg-muted/30 space-y-3">
              <label className="text-[11px] text-muted-foreground uppercase font-semibold tracking-wider block">
                {t('company.logo')}
              </label>
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-xl border border-dashed border-border flex items-center justify-center bg-background overflow-hidden shrink-0">
                  <ResilientImage
                    src={editForm.logo_url}
                    alt="Logo"
                    className="w-full h-full object-contain"
                    fallbackClassName="w-full h-full border-0 rounded-none"
                    compact
                  />
                </div>
                <label className="flex-1 cursor-pointer bg-background border border-border hover:bg-muted rounded-lg transition-all px-3.5 py-2.5 text-center flex items-center justify-center gap-2">
                  <Upload className="w-3.5 h-3.5 text-muted-foreground" />
                  <span className="text-xs font-semibold text-foreground">{t('companyWb.logoUploadLabel')}</span>
                  <input type="file" accept="image/*" onChange={(e) => handleLogoUpload(e, true)} className="hidden" />
                </label>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-muted-foreground font-medium block">
                  {t('companyWb.logoUrlLabel')}
                </label>
                <input
                  type="text"
                  value={editForm.logo_url.startsWith('data:') ? '' : editForm.logo_url}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, logo_url: e.target.value }))}
                  placeholder="https://example.com/logo.png"
                  className="w-full bg-background border border-border rounded-lg text-foreground px-3 py-2 text-xs outline-none focus:border-primary"
                />
              </div>
            </div>
          </div>
        </form>
      </EnterpriseModal>

      {/* Delete / Archive Confirmation EnterpriseModal */}
      <EnterpriseModal
        isOpen={Boolean(pendingDeleteCompany)}
        onClose={() => !deleting && setPendingDeleteCompany(null)}
        title={isFounder ? t('companyWb.confirmDeleteTitle') : t('companyWb.confirmArchiveTitle')}
        subtitle={pendingDeleteCompany?.name}
        icon={<AlertTriangle className="w-4 h-4 text-rose-500" />}
        size="md"
        className="max-w-md"
        footer={
          <div className="flex items-center justify-between gap-2 w-full">
            <span className="text-[11px] text-muted-foreground hidden sm:inline">{t('notesWb.enterHint')}</span>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                data-confirm-cancel="true"
                disabled={deleting}
                onClick={() => setPendingDeleteCompany(null)}
                className="px-4 py-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
              >
                {t('common.cancel')}
              </button>
              <button
                ref={deleteConfirmBtnRef}
                type="button"
                disabled={deleting}
                onClick={handleConfirmDeleteCompany}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isFounder ? t('companyWb.confirmDeleteBtn') : t('companyWb.confirmArchiveBtn')}</span>
              </button>
            </div>
          </div>
        }
      >
        <p className="text-xs sm:text-sm text-foreground leading-relaxed">
          {isFounder ? t('companyWb.confirmDeleteDesc') : t('companyWb.confirmArchiveDesc')}
        </p>
      </EnterpriseModal>
    </>
  );
}
