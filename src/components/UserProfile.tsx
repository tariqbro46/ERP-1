import React, { useState, useEffect, useCallback } from 'react';
import {
  User,
  Mail,
  Phone,
  Briefcase,
  MapPin,
  AlignLeft,
  Camera,
  Loader2,
  Save,
  CheckCircle2,
  CloudLightning,
  Globe,
  Building2,
  Calendar,
  Clock,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useLanguage } from '../contexts/LanguageContext';
import { erpService } from '../services/erpService';
import { cn, formatOptionalDate } from '../lib/utils';
import { ResilientImage } from './ImageNotFoundFrame';
import { UserProfileWorkbench } from './profile/UserProfileWorkbench';
import { AvatarPickerPanel } from './profile/AvatarPickerPanel';
import { STANDARD_DEFAULT_AVATAR_ID, resolveUserAvatar } from '../utils/avatarPresets';

const PROFILE_EXT_TTL = 1800000; // 30 minutes

export default function UserProfile() {
  const { user, company, firebaseUser } = useAuth();
  const settings = useSettings();
  const { t } = useLanguage();
  const isWorkbenchMode = settings.userProfilePageUiStyle !== 'classic';

  // Profile data states
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [secondaryPhone, setSecondaryPhone] = useState('');
  const [designation, setDesignation] = useState('');
  const [department, setDepartment] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [country, setCountry] = useState('');
  const [address, setAddress] = useState('');
  const [bio, setBio] = useState('');
  const [profilePic, setProfilePic] = useState('');
  const [avatarPresetId, setAvatarPresetId] = useState<string>(STANDARD_DEFAULT_AVATAR_ID);

  // Status states
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [profileRawData, setProfileRawData] = useState<Record<string, any> | null>(null);
  const [associatedCompanies, setAssociatedCompanies] = useState<any[]>([]);
  const [companiesLoading, setCompaniesLoading] = useState(false);

  const applyProfileFields = useCallback(
    (data: Record<string, any> | null | undefined) => {
      const merged = { ...(user || {}), ...(data || {}) } as Record<string, any>;
      setProfileRawData(merged);
      setDisplayName(merged.displayName || '');
      setPhone(merged.phone || '');
      setSecondaryPhone(merged.secondaryPhone || '');
      setDesignation(merged.designation || '');
      setDepartment(merged.department || '');
      setCity(merged.city || '');
      setStateName(merged.state || '');
      setCountry(merged.country || '');
      setAddress(merged.address || '');
      setBio(merged.bio || '');
      setProfilePic(merged.photoURL || '');
      setAvatarPresetId(merged.avatarPresetId || STANDARD_DEFAULT_AVATAR_ID);
    },
    [user]
  );

  const persistExtendedProfileCache = useCallback(
    (uid: string, data: Record<string, any>) => {
      try {
        localStorage.setItem(
          `user_profile_ext_${uid}`,
          JSON.stringify({ data, timestamp: Date.now() })
        );
      } catch {
        // Ignore storage errors
      }
      try {
        const rawAuth = localStorage.getItem('cached_auth_profile');
        if (rawAuth) {
          const parsedAuth = JSON.parse(rawAuth);
          if (parsedAuth && parsedAuth.uid === uid) {
            localStorage.setItem(
              'cached_auth_profile',
              JSON.stringify({
                ...parsedAuth,
                ...(data.displayName !== undefined ? { displayName: data.displayName } : {}),
                ...(data.photoURL !== undefined ? { photoURL: data.photoURL } : {}),
                ...(data.avatarPresetId !== undefined ? { avatarPresetId: data.avatarPresetId } : {}),
              })
            );
          }
        }
      } catch {
        // Ignore storage errors
      }
    },
    []
  );

  const loadAssociatedCompanies = useCallback(
    async (forceRefresh = false) => {
      if (!user?.uid) return;
      setCompaniesLoading(true);
      try {
        const list = await erpService.getUserCompanies(user.uid, false, forceRefresh);
        const items = Array.isArray(list) ? [...list] : [];
        if (company?.id && !items.some((c: any) => c?.id === company.id)) {
          items.unshift(company);
        }
        setAssociatedCompanies(items);
      } catch (err) {
        console.warn('Failed loading associated companies:', err);
        setAssociatedCompanies(company?.id ? [company] : []);
      } finally {
        setCompaniesLoading(false);
      }
    },
    [user?.uid, company]
  );

  const loadProfileData = useCallback(
    async (forceRefresh = false) => {
      if (!user) return;
      if (forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      loadAssociatedCompanies(forceRefresh);

      try {
        if (!forceRefresh) {
          // 1. Check dedicated extended profile cache first (0 Firestore reads)
          try {
            const rawExt = localStorage.getItem(`user_profile_ext_${user.uid}`);
            if (rawExt) {
              const parsed = JSON.parse(rawExt);
              if (parsed?.data && Date.now() - (parsed.timestamp || 0) < PROFILE_EXT_TTL) {
                applyProfileFields(parsed.data);
                setLoading(false);
                return;
              }
            }
          } catch {
            // Ignore cache parse issues
          }

          // 2. Check cached users collection snapshot if available (0 Firestore reads)
          if (user.companyId) {
            const cachedUsers = erpService.getCachedCollectionSnapshot('users', user.companyId);
            const matchedUser = Array.isArray(cachedUsers)
              ? cachedUsers.find((u: any) => u.uid === user.uid || u.id === user.uid)
              : null;
            if (matchedUser) {
              applyProfileFields(matchedUser);
              persistExtendedProfileCache(user.uid, matchedUser);
              setLoading(false);
              return;
            }
          }

          // 3. Hydrate immediately from AuthContext cached profile if offline/minimal,
          //    and only fetch Firestore once if extended profile cache wasn't populated yet.
          applyProfileFields(user);
        }

        if (!erpService.canQueryNetwork()) {
          applyProfileFields(user);
          return;
        }
        const result = await erpService.getUserProfileDoc(user.uid);
        if (result.exists && result.data) {
          applyProfileFields(result.data);
          persistExtendedProfileCache(user.uid, result.data);
        } else {
          applyProfileFields(user);
        }
      } catch (err) {
        console.error('Failed loading extended profile:', err);
        applyProfileFields(user);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user, applyProfileFields, persistExtendedProfileCache, loadAssociatedCompanies]
  );

  useEffect(() => {
    loadProfileData(false);
  }, [loadProfileData]);

  // Handle compression & upload of profile picture
  const handleProfilePicUpload = (file: File) => {
    if (!file || !user) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = async () => {
        const maxBytes = 100 * 1024;
        let max_size = 180;
        let quality = 0.85;
        let compressedBase64 = '';

        for (let attempt = 0; attempt < 6; attempt++) {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          if (width > height) {
            if (width > max_size) {
              height *= max_size / width;
              width = max_size;
            }
          } else if (height > max_size) {
            width *= max_size / height;
            height = max_size;
          }
          canvas.width = Math.max(1, Math.round(width));
          canvas.height = Math.max(1, Math.round(height));

          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
          compressedBase64 = canvas.toDataURL('image/jpeg', quality);
          if (compressedBase64.length < maxBytes) break;
          quality = Math.max(0.3, quality - 0.15);
          max_size = Math.max(96, Math.round(max_size * 0.8));
        }

        if (compressedBase64.length >= maxBytes) {
          setErrorMsg('Image is too large even after compression (must be under 100KB).');
          return;
        }

        try {
          setIsUploading(true);
          setErrorMsg('');
          const res = await erpService.updateUserProfileFields(user.uid, { photoURL: compressedBase64 });
          if (!res.updated) {
            setErrorMsg(
              res.reason === 'offline'
                ? 'You are offline. Profile photo cannot be updated right now.'
                : 'Daily usage limit or cooldown active. Please try again later.'
            );
            return;
          }
          setProfilePic(compressedBase64);

          const cachedPayload = {
            displayName,
            phone,
            secondaryPhone,
            designation,
            department,
            city,
            state: stateName,
            country,
            address,
            bio,
            photoURL: compressedBase64,
            avatarPresetId,
          };
          persistExtendedProfileCache(user.uid, cachedPayload);
          erpService._patchUserCache(user.uid, { photoURL: compressedBase64 }, user.companyId);

          setSuccessMsg(t('profileWb.photoUpdated'));
          setTimeout(() => setSuccessMsg(''), 4000);
        } catch (err) {
          console.error('Failed uploading profile picture:', err);
          setErrorMsg(t('profileWb.photoError'));
        } finally {
          setIsUploading(false);
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleProfilePicUpload(file);
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleProfilePicUpload(e.dataTransfer.files[0]);
    }
  };

  const handleSelectAvatarPreset = async (presetId: string) => {
    if (!user) return;
    try {
      setSavingAvatar(true);
      setErrorMsg('');
      const patch = { avatarPresetId: presetId, photoURL: '' };
      const res = await erpService.updateUserProfileFields(user.uid, patch);
      if (!res.updated) {
        setErrorMsg(
          res.reason === 'offline'
            ? 'You are offline. Avatar preset cannot be updated right now.'
            : 'Daily usage limit or cooldown active. Please try again later.'
        );
        return;
      }
      setAvatarPresetId(presetId);
      setProfilePic('');
      const cachedPayload = {
        displayName,
        phone,
        secondaryPhone,
        designation,
        department,
        city,
        state: stateName,
        country,
        address,
        bio,
        photoURL: '',
        avatarPresetId: presetId,
      };
      persistExtendedProfileCache(user.uid, cachedPayload);
      erpService._patchUserCache(user.uid, patch, user.companyId);
      setSuccessMsg(t('profileWb.photoUpdated'));
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err) {
      console.error('Failed updating avatar preset:', err);
      setErrorMsg(t('profileWb.photoError'));
    } finally {
      setSavingAvatar(false);
    }
  };

  const handleRemoveCustomPhoto = async () => {
    await handleSelectAvatarPreset(STANDARD_DEFAULT_AVATAR_ID);
  };

  // Save all profile details
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    try {
      setSaving(true);
      setErrorMsg('');
      setSuccessMsg('');

      const updates = {
        displayName: displayName.trim(),
        phone: phone.trim(),
        secondaryPhone: secondaryPhone.trim(),
        designation: designation.trim(),
        department: department.trim(),
        city: city.trim(),
        state: stateName.trim(),
        country: country.trim(),
        address: address.trim(),
        bio: bio.trim(),
      };

      const res = await erpService.updateUserProfileFields(user.uid, updates);
      if (!res.updated) {
        setErrorMsg(
          res.reason === 'offline'
            ? 'You are offline. Profile changes cannot be saved right now.'
            : 'Daily usage limit or cooldown active. Please try again later.'
        );
        return;
      }

      persistExtendedProfileCache(user.uid, { ...updates, photoURL: profilePic, avatarPresetId });
      erpService._patchUserCache(user.uid, updates, user.companyId);

      setSuccessMsg(t('profileWb.saveSuccess'));
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setTimeout(() => setSuccessMsg(''), 5000);
    } catch (err) {
      console.error('Error saving profile changes:', err);
      setErrorMsg(t('profileWb.saveError'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col h-[calc(100vh-100px)] items-center justify-center space-y-4">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <p className="text-xs font-mono uppercase tracking-widest text-muted-foreground animate-pulse">
          {t('profileWb.loading')}
        </p>
      </div>
    );
  }

  const accountMeta = erpService.resolveUserAccountDates(profileRawData || user, firebaseUser);
  const accountCreatedText = formatOptionalDate(accountMeta.accountCreatedAt);
  const lastLoginText = formatOptionalDate(accountMeta.lastLoginAt, 'dd MMM yyyy, hh:mm a');
  const emailVerified = accountMeta.emailVerified;
  const accountStatus = accountMeta.status || 'active';

  if (isWorkbenchMode) {
    return (
      <UserProfileWorkbench
        userUid={user?.uid || ''}
        userEmail={user?.email || ''}
        userRole={user?.role || 'Staff'}
        companyName={company?.name}
        activeCompanyId={company?.id}
        accountCreatedText={accountCreatedText}
        lastLoginText={lastLoginText}
        emailVerified={emailVerified}
        accountStatus={accountStatus}
        associatedCompanies={associatedCompanies}
        companiesLoading={companiesLoading}
        displayName={displayName}
        onDisplayNameChange={setDisplayName}
        phone={phone}
        onPhoneChange={setPhone}
        secondaryPhone={secondaryPhone}
        onSecondaryPhoneChange={setSecondaryPhone}
        designation={designation}
        onDesignationChange={setDesignation}
        department={department}
        onDepartmentChange={setDepartment}
        city={city}
        onCityChange={setCity}
        stateName={stateName}
        onStateNameChange={setStateName}
        country={country}
        onCountryChange={setCountry}
        address={address}
        onAddressChange={setAddress}
        bio={bio}
        onBioChange={setBio}
        profilePic={profilePic}
        avatarPresetId={avatarPresetId}
        savingAvatar={savingAvatar}
        onSelectAvatarPreset={handleSelectAvatarPreset}
        onRemoveCustomPhoto={handleRemoveCustomPhoto}
        saving={saving}
        isUploading={isUploading}
        refreshing={refreshing}
        successMsg={successMsg}
        errorMsg={errorMsg}
        dragActive={dragActive}
        onDrag={handleDrag}
        onDrop={handleDrop}
        onFileChange={handleFileChange}
        onRefresh={() => loadProfileData(true)}
        onSaveProfile={handleSaveProfile}
      />
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-70px)] bg-background">
      {/* Main Form Area (Scrollable body below) */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
        <div className="max-w-4xl mx-auto">
          {successMsg && (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-500 text-xs rounded-xl flex items-center gap-2.5 animate-fadeIn">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span className="font-semibold">{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/20 text-rose-500 text-xs rounded-xl flex items-center gap-2.5 animate-fadeIn">
              <CloudLightning className="w-4 h-4 shrink-0" />
              <span className="font-semibold">{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="space-y-6">
            {/* Banner Header Card with Profile Picture upload */}
            <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm relative">
              <div className="h-28 bg-linear-to-r from-primary/25 to-highlight/10 relative" />

              <div className="p-5 pt-0 flex flex-col sm:flex-row sm:items-end gap-5 relative -mt-10">
                <div
                  onDragEnter={handleDrag}
                  onDragOver={handleDrag}
                  onDragLeave={handleDrag}
                  onDrop={handleDrop}
                  className={cn(
                    'relative w-24 h-24 rounded-full border-4 border-card overflow-hidden bg-muted flex items-center justify-center shrink-0 shadow-md group/avatar cursor-pointer',
                    dragActive ? 'border-primary' : 'border-card'
                  )}
                  onClick={() => document.getElementById('profile-file-uploader')?.click()}
                  title={t('profileWb.uploadHint')}
                >
                  <input
                    type="file"
                    id="profile-file-uploader"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  {isUploading ? (
                    <div className="absolute inset-0 bg-background/50 flex items-center justify-center z-10">
                      <Loader2 className="w-6 h-6 animate-spin text-primary" />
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
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover/avatar:opacity-100 flex flex-col items-center justify-center text-white transition-opacity text-[9px] font-bold">
                        <Camera className="w-4 h-4 mb-1" />
                        <span>{t('profileWb.uploadLabel')}</span>
                      </div>
                    </>
                  )}
                </div>

                <div className="flex-1 min-w-0 pb-1">
                  <h3 className="text-md font-bold text-foreground flex items-center gap-2">
                    <span>{displayName || user?.displayName || t('profileWb.title')}</span>
                    <span className="text-[10px] uppercase tracking-wider font-extrabold px-2 py-0.5 rounded bg-primary text-primary-foreground font-mono">
                      {user?.role || 'Staff'}
                    </span>
                  </h3>
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-1">
                    <Mail className="w-3.5 h-3.5" />
                    <span>{user?.email}</span>
                  </p>
                  <p className="text-[10px] text-muted-foreground/80 mt-1 font-mono uppercase tracking-widest">
                    {t('profileWb.sessionAuthorized')}
                  </p>
                </div>
              </div>

              {dragActive && (
                <div className="absolute inset-0 bg-primary/10 backdrop-blur-xs border-2 border-dashed border-primary rounded-2xl flex items-center justify-center z-50">
                  <div className="text-center space-y-1">
                    <Camera className="w-8 h-8 animate-bounce text-primary mx-auto" />
                    <p className="text-xs font-bold text-primary">{t('profileWb.dropImage')}</p>
                  </div>
                </div>
              )}
            </div>

            <AvatarPickerPanel
              profilePic={profilePic}
              avatarPresetId={avatarPresetId}
              isUploading={isUploading}
              isSavingAvatar={savingAvatar}
              onUploadClick={() => document.getElementById('profile-file-uploader')?.click()}
              onRemoveCustomPhoto={handleRemoveCustomPhoto}
              onSelectPreset={handleSelectAvatarPreset}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Card Section: Personal Parameters */}
              <div className="bg-card border border-border rounded-xl p-4 md:p-5 space-y-4 shadow-sm">
                <div className="flex items-center gap-2 border-b border-border pb-2.5">
                  <User className="w-4 h-4 text-primary" />
                  <h4 className="text-xs font-black uppercase tracking-wider text-foreground">
                    {t('profileWb.personalSection')}
                  </h4>
                </div>

                <div className="space-y-3.5">
                  <div>
                    <label className="block text-[10px] font-extrabold uppercase tracking-wide text-muted-foreground mb-1">
                      {t('profileWb.fullName')}
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        required
                        className="w-full h-9 bg-background border border-border rounded-lg pl-3 pr-8 text-xs font-bold text-foreground focus:outline-hidden focus:border-primary transition-colors"
                        placeholder={t('profileWb.fullNamePlaceholder')}
                      />
                      <User className="w-3.5 h-3.5 text-muted-foreground absolute right-3 top-3" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-extrabold uppercase tracking-wide text-muted-foreground mb-1">
                      {t('profileWb.emailReadonly')}
                    </label>
                    <div className="relative">
                      <input
                        type="email"
                        value={user?.email || ''}
                        disabled
                        className="w-full h-9 bg-muted/65 border border-border rounded-lg pl-3 pr-8 text-xs font-bold text-muted-foreground cursor-not-allowed select-none"
                      />
                      <Mail className="w-3.5 h-3.5 text-muted-foreground absolute right-3 top-3" />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-[10px] font-extrabold uppercase tracking-wide text-muted-foreground mb-1">
                        {t('profileWb.primaryPhone')}
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className="w-full h-9 bg-background border border-border rounded-lg pl-3 pr-8 text-xs font-bold text-foreground focus:outline-hidden focus:border-primary transition-colors"
                          placeholder={t('profileWb.phonePlaceholder')}
                        />
                        <Phone className="w-3.5 h-3.5 text-muted-foreground absolute right-3 top-3" />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-extrabold uppercase tracking-wide text-muted-foreground mb-1">
                        {t('profileWb.secondaryPhone')}
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          value={secondaryPhone}
                          onChange={(e) => setSecondaryPhone(e.target.value)}
                          className="w-full h-9 bg-background border border-border rounded-lg pl-3 pr-8 text-xs font-bold text-foreground focus:outline-hidden focus:border-primary transition-colors"
                          placeholder={t('profileWb.phonePlaceholder')}
                        />
                        <Phone className="w-3.5 h-3.5 text-muted-foreground absolute right-3 top-3" />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-extrabold uppercase tracking-wide text-muted-foreground mb-1">
                      {t('profileWb.designation')}
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={designation}
                        onChange={(e) => setDesignation(e.target.value)}
                        className="w-full h-9 bg-background border border-border rounded-lg pl-3 pr-8 text-xs font-bold text-foreground focus:outline-hidden focus:border-primary transition-colors"
                        placeholder={t('profileWb.designationPlaceholder')}
                      />
                      <Briefcase className="w-3.5 h-3.5 text-muted-foreground absolute right-3 top-3" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-extrabold uppercase tracking-wide text-muted-foreground mb-1">
                      {t('profileWb.department')}
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        className="w-full h-9 bg-background border border-border rounded-lg pl-3 pr-8 text-xs font-bold text-foreground focus:outline-hidden focus:border-primary transition-colors"
                        placeholder={t('profileWb.departmentPlaceholder')}
                      />
                      <Globe className="w-3.5 h-3.5 text-muted-foreground absolute right-3 top-3" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Card Section: Geographic Location */}
              <div className="bg-card border border-border rounded-xl p-4 md:p-5 space-y-4 shadow-sm">
                <div className="flex items-center gap-2 border-b border-border pb-2.5">
                  <MapPin className="w-4 h-4 text-primary" />
                  <h4 className="text-xs font-black uppercase tracking-wider text-foreground">
                    {t('profileWb.locationSection')}
                  </h4>
                </div>

                <div className="space-y-3.5">
                  <div className="grid grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-[10px] font-extrabold uppercase tracking-wide text-muted-foreground mb-1">
                        {t('profileWb.city')}
                      </label>
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-bold text-foreground focus:outline-hidden focus:border-primary transition-colors"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-extrabold uppercase tracking-wide text-muted-foreground mb-1">
                        {t('profileWb.state')}
                      </label>
                      <input
                        type="text"
                        value={stateName}
                        onChange={(e) => setStateName(e.target.value)}
                        className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-bold text-foreground focus:outline-hidden focus:border-primary transition-colors"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-extrabold uppercase tracking-wide text-muted-foreground mb-1">
                      {t('profileWb.country')}
                    </label>
                    <input
                      type="text"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-bold text-foreground focus:outline-hidden focus:border-primary transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-extrabold uppercase tracking-wide text-muted-foreground mb-1">
                      {t('profileWb.address')}
                    </label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full h-9 bg-background border border-border rounded-lg px-3 text-xs font-bold text-foreground focus:outline-hidden focus:border-primary transition-colors"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Area Section: Professional Bio */}
            <div className="bg-card border border-border rounded-xl p-4 md:p-5 space-y-4 shadow-sm">
              <div className="flex items-center gap-2 border-b border-border pb-2.5">
                <AlignLeft className="w-4 h-4 text-primary" />
                <h4 className="text-xs font-black uppercase tracking-wider text-foreground">
                  {t('profileWb.bioSection')}
                </h4>
              </div>

              <div>
                <label className="block text-[10px] font-extrabold uppercase tracking-wide text-muted-foreground mb-1">
                  {t('profileWb.bioLabel')}
                </label>
                <textarea
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  rows={4}
                  className="w-full bg-background border border-border rounded-lg p-3 text-xs font-bold text-foreground focus:outline-hidden focus:border-primary transition-colors"
                  placeholder={t('profileWb.bioPlaceholder')}
                />
              </div>
            </div>

            {/* Account Metadata & Associated Companies */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="bg-card border border-border rounded-xl p-4 md:p-5 space-y-3.5 shadow-sm">
                <div className="flex items-center gap-2 border-b border-border pb-2.5">
                  <ShieldCheck className="w-4 h-4 text-primary" />
                  <h4 className="text-xs font-black uppercase tracking-wider text-foreground">
                    {t('profileWb.accountMetaSection')}
                  </h4>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-muted/40 border border-border/60 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-primary" />
                      {t('profileWb.accountCreated')}
                    </span>
                    <p className="font-bold text-foreground tabular-nums">{accountCreatedText}</p>
                  </div>
                  <div className="p-3 rounded-lg bg-muted/40 border border-border/60 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                      <Clock className="w-3 h-3 text-primary" />
                      {t('profileWb.lastLogin')}
                    </span>
                    <p className="font-bold text-foreground tabular-nums">{lastLoginText}</p>
                  </div>
                  <div className="p-3 rounded-lg bg-muted/40 border border-border/60 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                      {t('profileWb.emailStatus')}
                    </span>
                    {emailVerified === undefined ? (
                      <p className="font-bold text-muted-foreground">—</p>
                    ) : emailVerified ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold uppercase">
                        <CheckCircle2 className="w-3 h-3" />
                        {t('profileWb.verifiedBadge')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[10px] font-bold uppercase">
                        <AlertCircle className="w-3 h-3" />
                        {t('profileWb.unverifiedBadge')}
                      </span>
                    )}
                  </div>
                  <div className="p-3 rounded-lg bg-muted/40 border border-border/60 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                      {t('profileWb.accountStatus')}
                    </span>
                    <span className={cn(
                      'inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase',
                      accountStatus === 'disabled'
                        ? 'bg-rose-500/10 text-rose-500'
                        : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    )}>
                      {accountStatus === 'disabled' ? t('profileWb.statusDisabled') : t('profileWb.statusActive')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-card border border-border rounded-xl p-4 md:p-5 space-y-3.5 shadow-sm">
                <div className="flex items-center justify-between gap-2 border-b border-border pb-2.5">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-primary" />
                    <h4 className="text-xs font-black uppercase tracking-wider text-foreground">
                      {t('profileWb.associatedCompanies')}
                    </h4>
                  </div>
                  <span className="text-[10px] font-mono font-bold text-muted-foreground">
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
                      const isCurrent = comp?.id === company?.id;
                      const isOwner = Boolean(user?.uid && (comp?.ownerId === user.uid || comp?.createdBy === user.uid));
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
                            <p className="text-[10px] text-muted-foreground mt-0.5">
                              {t('profileWb.createdLabel')}: {compCreated}
                            </p>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-background border border-border text-[9px] font-bold uppercase text-muted-foreground shrink-0">
                            {isOwner ? t('profileWb.ownerTag') : (user?.role || t('profileWb.memberTag'))}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-border">
              <button
                type="submit"
                disabled={saving}
                className="w-full sm:w-auto h-10 px-5 bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 rounded-lg text-xs font-black uppercase tracking-widest transition-all flex items-center justify-center gap-2 shadow-sm font-mono"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t('profileWb.saving')}</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>{t('profileWb.saveBtn')}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
