import React from 'react';
import {
  AlertCircle,
  AlignLeft,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  CloudLightning,
  Globe,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Save,
  ShieldCheck,
  User,
} from 'lucide-react';
import { cn, formatOptionalDate } from '../../lib/utils';
import { useLanguage } from '../../contexts/LanguageContext';
import { ResilientImage } from '../ImageNotFoundFrame';
import { resolveUserAvatar } from '../../utils/avatarPresets';
import { AvatarPickerPanel } from './AvatarPickerPanel';

interface UserProfileWorkbenchProps {
  userUid: string;
  userEmail: string;
  userRole: string;
  companyName?: string;
  activeCompanyId?: string;
  accountCreatedText: string;
  lastLoginText: string;
  emailVerified?: boolean;
  accountStatus: string;
  associatedCompanies: any[];
  companiesLoading: boolean;
  displayName: string;
  onDisplayNameChange: (val: string) => void;
  phone: string;
  onPhoneChange: (val: string) => void;
  secondaryPhone: string;
  onSecondaryPhoneChange: (val: string) => void;
  designation: string;
  onDesignationChange: (val: string) => void;
  department: string;
  onDepartmentChange: (val: string) => void;
  city: string;
  onCityChange: (val: string) => void;
  stateName: string;
  onStateNameChange: (val: string) => void;
  country: string;
  onCountryChange: (val: string) => void;
  address: string;
  onAddressChange: (val: string) => void;
  bio: string;
  onBioChange: (val: string) => void;
  profilePic: string;
  avatarPresetId?: string;
  savingAvatar?: boolean;
  onSelectAvatarPreset?: (presetId: string) => void;
  onRemoveCustomPhoto?: () => void;
  saving: boolean;
  isUploading: boolean;
  refreshing: boolean;
  successMsg: string;
  errorMsg: string;
  dragActive: boolean;
  onDrag: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRefresh: () => void;
  onSaveProfile: (e: React.FormEvent) => void;
}

export const UserProfileWorkbench: React.FC<UserProfileWorkbenchProps> = ({
  userUid,
  userEmail,
  userRole,
  companyName,
  activeCompanyId,
  accountCreatedText,
  lastLoginText,
  emailVerified,
  accountStatus,
  associatedCompanies,
  companiesLoading,
  displayName,
  onDisplayNameChange,
  phone,
  onPhoneChange,
  secondaryPhone,
  onSecondaryPhoneChange,
  designation,
  onDesignationChange,
  department,
  onDepartmentChange,
  city,
  onCityChange,
  stateName,
  onStateNameChange,
  country,
  onCountryChange,
  address,
  onAddressChange,
  bio,
  onBioChange,
  profilePic,
  avatarPresetId,
  savingAvatar = false,
  onSelectAvatarPreset,
  onRemoveCustomPhoto,
  saving,
  isUploading,
  refreshing,
  successMsg,
  errorMsg,
  dragActive,
  onDrag,
  onDrop,
  onFileChange,
  onRefresh,
  onSaveProfile,
}) => {
  const { t } = useLanguage();

  return (
    <form
      onSubmit={onSaveProfile}
      className="h-[calc(100dvh-3.5rem)] bg-background text-foreground flex flex-col overflow-hidden"
    >
      {/* Fixed Single-Line Workbench Header */}
      <div className="shrink-0 z-30 bg-card/95 backdrop-blur-md border-b border-border px-4 lg:px-5 py-2.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <User className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs sm:text-sm font-bold text-foreground truncate">
                  {displayName || userEmail || t('profileWb.title')}
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 whitespace-nowrap">
                  {userRole}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground truncate">
                {userEmail}
                {companyName ? ` · ${companyName}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="h-8 px-2.5 rounded-lg border border-border bg-card text-foreground hover:bg-muted transition-colors text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title={t('wb.refresh')}
            >
              <RefreshCw className={cn('w-3.5 h-3.5 text-primary', refreshing && 'animate-spin')} />
              <span>{t('wb.refresh')}</span>
            </button>

            <button
              type="submit"
              disabled={saving}
              className="h-8 px-3.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs whitespace-nowrap"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{saving ? t('profileWb.saving') : t('profileWb.saveBtn')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 lg:p-6">
        <div className="max-w-5xl mx-auto space-y-5">
          {successMsg && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs rounded-xl flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className="font-semibold">{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs rounded-xl flex items-center gap-2.5">
              <CloudLightning className="w-4 h-4 shrink-0" />
              <span className="font-semibold">{errorMsg}</span>
            </div>
          )}

          {/* Identity Summary Strip */}
          <div className="bg-card border border-border rounded-xl overflow-hidden shadow-xs relative">
            <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4">
              <div
                onDragEnter={onDrag}
                onDragOver={onDrag}
                onDragLeave={onDrag}
                onDrop={onDrop}
                onClick={() => document.getElementById('profile-file-uploader-wb')?.click()}
                title={t('profileWb.uploadHint')}
                className={cn(
                  'relative w-20 h-20 rounded-full border-2 overflow-hidden bg-muted flex items-center justify-center shrink-0 shadow-xs group/avatar cursor-pointer',
                  dragActive ? 'border-primary' : 'border-border'
                )}
              >
                <input
                  type="file"
                  id="profile-file-uploader-wb"
                  accept="image/*"
                  onChange={onFileChange}
                  className="hidden"
                />
                {isUploading ? (
                  <div className="absolute inset-0 bg-background/60 flex items-center justify-center z-10">
                    <Loader2 className="w-5 h-5 animate-spin text-primary" />
                  </div>
                ) : (
                  <>
                    <ResilientImage
                      src={resolveUserAvatar(profilePic, avatarPresetId)}
                      alt={t('profileWb.avatarAlt')}
                      className="w-full h-full object-cover transition-transform group-hover/avatar:scale-105"
                      fallbackClassName="w-full h-full border-0 rounded-none"
                      compact
                    />
                    <div className="absolute inset-0 bg-black/45 opacity-0 group-hover/avatar:opacity-100 flex flex-col items-center justify-center text-white transition-opacity text-[9px] font-bold">
                      <Camera className="w-3.5 h-3.5 mb-0.5" />
                      <span>{t('profileWb.uploadLabel')}</span>
                    </div>
                  </>
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-foreground">
                    {displayName || t('profileWb.title')}
                  </h2>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 text-[10px] font-bold uppercase tracking-wider">
                    <ShieldCheck className="w-3 h-3" />
                    {t('profileWb.sessionAuthorized')}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 shrink-0" />
                  <span>{userEmail}</span>
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {designation || department
                    ? [designation, department].filter(Boolean).join(' · ')
                    : t('profileWb.subtitle')}
                </p>
              </div>
            </div>

            {dragActive && (
              <div className="absolute inset-0 bg-primary/10 backdrop-blur-xs border-2 border-dashed border-primary rounded-xl flex items-center justify-center z-50">
                <div className="text-center space-y-1">
                  <Camera className="w-7 h-7 animate-bounce text-primary mx-auto" />
                  <p className="text-xs font-bold text-primary">{t('profileWb.dropImage')}</p>
                </div>
              </div>
            )}
          </div>

          {onSelectAvatarPreset && onRemoveCustomPhoto && (
            <AvatarPickerPanel
              profilePic={profilePic}
              avatarPresetId={avatarPresetId}
              isUploading={isUploading}
              isSavingAvatar={savingAvatar}
              onUploadClick={() => document.getElementById('profile-file-uploader-wb')?.click()}
              onRemoveCustomPhoto={onRemoveCustomPhoto}
              onSelectPreset={onSelectAvatarPreset}
              compact
            />
          )}

          {/* Structured Sections */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Personal & Role Credentials */}
            <div className="bg-card border border-border rounded-xl p-4 sm:p-5 space-y-3.5 shadow-xs">
              <div className="flex items-center gap-2 border-b border-border pb-2.5">
                <User className="w-4 h-4 text-primary" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t('profileWb.personalSection')}
                </h3>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    {t('profileWb.fullName')}
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => onDisplayNameChange(e.target.value)}
                      required
                      className="w-full h-9 bg-background border border-border rounded-lg pl-3 pr-8 text-xs font-semibold text-foreground outline-none focus:border-primary transition-colors"
                      placeholder={t('profileWb.fullNamePlaceholder')}
                    />
                    <User className="w-3.5 h-3.5 text-muted-foreground absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    {t('profileWb.emailReadonly')}
                  </label>
                  <div className="relative">
                    <input
                      type="email"
                      value={userEmail}
                      disabled
                      className="w-full h-9 bg-muted/65 border border-border rounded-lg pl-3 pr-8 text-xs font-semibold text-muted-foreground cursor-not-allowed select-none"
                    />
                    <Mail className="w-3.5 h-3.5 text-muted-foreground absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                      {t('profileWb.primaryPhone')}
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={phone}
                        onChange={(e) => onPhoneChange(e.target.value)}
                        className="w-full h-9 bg-background border border-border rounded-lg pl-3 pr-8 text-xs font-semibold text-foreground outline-none focus:border-primary transition-colors tabular-nums"
                        placeholder={t('profileWb.phonePlaceholder')}
                      />
                      <Phone className="w-3.5 h-3.5 text-muted-foreground absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                      {t('profileWb.secondaryPhone')}
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={secondaryPhone}
                        onChange={(e) => onSecondaryPhoneChange(e.target.value)}
                        className="w-full h-9 bg-background border border-border rounded-lg pl-3 pr-8 text-xs font-semibold text-foreground outline-none focus:border-primary transition-colors tabular-nums"
                        placeholder={t('profileWb.phonePlaceholder')}
                      />
                      <Phone className="w-3.5 h-3.5 text-muted-foreground absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                      {t('profileWb.designation')}
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={designation}
                        onChange={(e) => onDesignationChange(e.target.value)}
                        className="w-full h-9 bg-background border border-border rounded-lg pl-3 pr-8 text-xs font-semibold text-foreground outline-none focus:border-primary transition-colors"
                        placeholder={t('profileWb.designationPlaceholder')}
                      />
                      <Briefcase className="w-3.5 h-3.5 text-muted-foreground absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                      {t('profileWb.department')}
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={department}
                        onChange={(e) => onDepartmentChange(e.target.value)}
                        className="w-full h-9 bg-background border border-border rounded-lg pl-3 pr-8 text-xs font-semibold text-foreground outline-none focus:border-primary transition-colors"
                        placeholder={t('profileWb.departmentPlaceholder')}
                      />
                      <Globe className="w-3.5 h-3.5 text-muted-foreground absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Location & Biography */}
            <div className="space-y-4">
              <div className="bg-card border border-border rounded-xl p-4 sm:p-5 space-y-3.5 shadow-xs">
                <div className="flex items-center gap-2 border-b border-border pb-2.5">
                  <MapPin className="w-4 h-4 text-primary" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    {t('profileWb.locationSection')}
                  </h3>
                </div>

                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                        {t('profileWb.city')}
                      </label>
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => onCityChange(e.target.value)}
                        className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-semibold text-foreground outline-none focus:border-primary transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                        {t('profileWb.state')}
                      </label>
                      <input
                        type="text"
                        value={stateName}
                        onChange={(e) => onStateNameChange(e.target.value)}
                        className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-semibold text-foreground outline-none focus:border-primary transition-colors"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                      {t('profileWb.country')}
                    </label>
                    <input
                      type="text"
                      value={country}
                      onChange={(e) => onCountryChange(e.target.value)}
                      className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-semibold text-foreground outline-none focus:border-primary transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                      {t('profileWb.address')}
                    </label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => onAddressChange(e.target.value)}
                      className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-semibold text-foreground outline-none focus:border-primary transition-colors"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-card border border-border rounded-xl p-4 sm:p-5 space-y-3 shadow-xs">
                <div className="flex items-center gap-2 border-b border-border pb-2.5">
                  <AlignLeft className="w-4 h-4 text-primary" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    {t('profileWb.bioSection')}
                  </h3>
                </div>
                <textarea
                  value={bio}
                  onChange={(e) => onBioChange(e.target.value)}
                  rows={3}
                  className="w-full bg-background border border-border rounded-lg p-3 text-xs font-medium text-foreground outline-none focus:border-primary transition-colors"
                  placeholder={t('profileWb.bioPlaceholder')}
                />
              </div>
            </div>
          </div>

          {/* Account Security Metadata & Associated Companies */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-card border border-border rounded-xl p-4 sm:p-5 space-y-3.5 shadow-xs">
              <div className="flex items-center gap-2 border-b border-border pb-2.5">
                <ShieldCheck className="w-4 h-4 text-primary" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t('profileWb.accountMetaSection')}
                </h3>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-muted/40 border border-border/60 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-primary" />
                    {t('profileWb.accountCreated')}
                  </span>
                  <div className="font-bold text-foreground tabular-nums">{accountCreatedText}</div>
                </div>
                <div className="p-3 rounded-lg bg-muted/40 border border-border/60 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                    <Clock className="w-3 h-3 text-primary" />
                    {t('profileWb.lastLogin')}
                  </span>
                  <div className="font-bold text-foreground tabular-nums">{lastLoginText}</div>
                </div>
                <div className="p-3 rounded-lg bg-muted/40 border border-border/60 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                    {t('profileWb.emailStatus')}
                  </span>
                  {emailVerified === undefined ? (
                    <span className="font-bold text-muted-foreground">—</span>
                  ) : emailVerified ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold uppercase">
                      <CheckCircle2 className="w-3 h-3" />
                      {t('profileWb.verifiedBadge')}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-bold uppercase">
                      <AlertCircle className="w-3 h-3" />
                      {t('profileWb.unverifiedBadge')}
                    </span>
                  )}
                </div>
                <div className="p-3 rounded-lg bg-muted/40 border border-border/60 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                    {t('profileWb.accountStatus')}
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase',
                      accountStatus === 'disabled'
                        ? 'bg-rose-500/15 text-rose-500'
                        : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    )}
                  >
                    {accountStatus === 'disabled' ? t('profileWb.statusDisabled') : t('profileWb.statusActive')}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-card border border-border rounded-xl p-4 sm:p-5 space-y-3.5 shadow-xs">
              <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-primary" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    {t('profileWb.associatedCompanies')}
                  </h3>
                </div>
                <span className="text-[11px] font-mono font-bold text-muted-foreground">
                  {associatedCompanies.length}
                </span>
              </div>

              {companiesLoading ? (
                <div className="flex items-center gap-2 text-xs text-muted-foreground py-4">
                  <Loader2 className="w-4 h-4 animate-spin text-primary" />
                  <span>{t('profileWb.loading')}</span>
                </div>
              ) : associatedCompanies.length === 0 ? (
                <p className="text-xs text-muted-foreground italic py-3">{t('profileWb.noCompanies')}</p>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {associatedCompanies.map((comp) => {
                    const isCurrent = comp?.id === activeCompanyId;
                    const isOwner = Boolean(userUid && (comp?.ownerId === userUid || comp?.createdBy === userUid));
                    const compCreated = formatOptionalDate(comp?.companyCreatedAt || comp?.createdAt || comp?.created_at);
                    return (
                      <div
                        key={comp.id}
                        className={cn(
                          'p-2.5 rounded-lg border flex items-center justify-between gap-3 text-xs',
                          isCurrent ? 'bg-primary/5 border-primary/30' : 'bg-muted/30 border-border/60'
                        )}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-foreground truncate">{comp.name || comp.id}</span>
                            {isCurrent && (
                              <span className="px-1.5 py-0.5 rounded bg-primary/15 text-primary text-[9px] font-bold uppercase">
                                {t('profileWb.currentCompanyTag')}
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-muted-foreground mt-0.5 tabular-nums">
                            {t('profileWb.createdLabel')}: {compCreated}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-background border border-border text-[9px] font-bold uppercase text-muted-foreground shrink-0">
                          {isOwner ? t('profileWb.ownerTag') : userRole}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom-Pinned Status & Save Strip */}
      <div className="shrink-0 bg-muted/95 backdrop-blur-xs border-t border-border px-4 lg:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-mono text-muted-foreground truncate">
          {userEmail} · {userRole}
        </span>
        <button
          type="submit"
          disabled={saving}
          className="h-8 px-4 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          <span>{saving ? t('profileWb.saving') : t('profileWb.saveBtn')}</span>
        </button>
      </div>
    </form>
  );
};
