import React, { createContext, useContext, useState, useEffect } from 'react';
import { auth, db } from '../firebase';
import { onAuthStateChanged, User as FirebaseUser, signOut } from 'firebase/auth';
import { doc, onSnapshot, setDoc, getDocs, collection, query, where, limit } from 'firebase/firestore';
import {
  erpService,
  isQuotaErrorLike,
  isResourceExhaustedCooldownActive,
  activateResourceExhaustedCooldown,
} from '../services/erpService';
import { emitNotificationsChanged } from '../utils/notificationUtils';
import type { LimitUpgradeDecision } from '../types';

export type UserRole = 'Founder' | 'Marketing Manager' | 'Marketing' | 'Admin' | 'Manager' | 'Staff' | 'Viewer';

export const FOUNDER_EMAIL = 'sapientman46@gmail.com';

export function isVerifiedFounderIdentity(
  firebaseUser?: Pick<FirebaseUser, 'email' | 'emailVerified'> | null,
  profile?: Pick<Profile, 'email' | 'emailVerified'> | null
): boolean {
  if (firebaseUser) {
    return (
      firebaseUser.email?.toLowerCase() === FOUNDER_EMAIL &&
      firebaseUser.emailVerified === true
    );
  }
  return (
    profile?.email?.toLowerCase() === FOUNDER_EMAIL &&
    profile?.emailVerified === true
  );
}

export const isAdminRole = (role?: string): boolean =>
  String(role || '').trim().toLowerCase() === 'admin';

export const isFounderRole = (role?: string): boolean =>
  String(role || '').trim().toLowerCase() === 'founder';

export interface Profile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  companyId: string;
  target_amount?: number;
  permissions?: string[];
  photoURL?: string;
  avatarPresetId?: string;
  showSystemGuide?: boolean;
  quotaLimit?: number;
  quotaUsed?: number;
  accountCreatedAt?: string | null;
  createdAt?: any;
  created_at?: any;
  lastLoginAt?: string | null;
  lastActiveAt?: any;
  status?: string;
  emailVerified?: boolean;
  settings?: Record<string, any>;
}

export interface CompanyData {
  id: string;
  name: string;
  subscriptionStatus: 'active' | 'inactive' | 'trial';
  planType: 'monthly' | 'yearly' | 'free';
  planId?: string;
  expiryDate: string;
  isAccessEnabled: boolean;
  extraFeatures?: string[];
  createdBy?: string;
  ownerId?: string;
  createdAt?: any;
  created_at?: any;
  companyCreatedAt?: string | null;
  financial_year_start?: string;
  financial_year_end?: string;
  booksBeginningFrom?: string;
  subscriptionStartDate?: string | null;
  startDate?: any;
  periodStart?: any;
  periodFrom?: any;
  activatedAt?: any;
  subscriptionEndDate?: string | null;
  endDate?: any;
  periodEnd?: any;
  periodTo?: any;
  subscriptionHistory?: any[];
  autoRenew?: boolean;
  quotaLimit?: number;
  quotaUsed?: number;
  quotaReads?: number;
  quotaWrites?: number;
  quotaDeletes?: number;
  quotaLastReset?: number;
  quotaLastResetDateStr?: string;
  quotaDisplayRule?: 'always' | 'exceed_50';
  quotaExceededMsg?: string;
  forceRefreshAt?: number;
  enableDaybookDateHighlight?: boolean;
  customLimits?: {
    vouchers?: number;
    items?: number;
    ledgers?: number;
    users?: number;
    godowns?: number;
    multiCurrency?: boolean;
    rolePermissions?: boolean;
  };
  limitRequestAccess?: {
    enabled: boolean;
    invitedBy?: string;
    invitedByEmail?: string;
    invitedAt?: any;
    message?: string;
    suggestedDimensions?: string[];
    activeRequestId?: string;
    lastApprovedAt?: string;
    lastDecision?: LimitUpgradeDecision;
  };
  search_config?: {
    placeholder?: string;
    showShortcut?: boolean;
    helpText?: string;
    iconColor?: string;
  };
}

interface AuthContextType {
  user: Profile | null;
  company: CompanyData | null;
  rolePermissions: Record<string, string[]> | null;
  firebaseUser: FirebaseUser | null;
  logout: () => Promise<void>;
  loading: boolean;
  isAdmin: boolean;
  isFounder: boolean;
  isMarketingManager: boolean;
  isSuperAdmin: boolean;
  hasPermission: (featureId: string) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const appLoadedAt = Date.now();

const isQuotaOrPermissionError = (err: any): boolean => {
  if (!err) return false;
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || err || '').toLowerCase();
  return (
    isQuotaErrorLike(err) ||
    code.includes('permission-denied') ||
    code.includes('permission_denied') ||
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions')
  );
};

const isOfflineOrQuotaCooldown = (): boolean => {
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
    if (isResourceExhaustedCooldownActive()) return true;
    const cooldownUntil = Number(localStorage.getItem('erp_quota_cooldown_until') || '0');
    return Number.isFinite(cooldownUntil) && cooldownUntil > Date.now();
  } catch {
    return false;
  }
};

let _lastAuthGuardWarnAt = 0;
const warnAuthGuardOnce = (label: string, err?: any) => {
  const now = Date.now();
  if (now - _lastAuthGuardWarnAt < 30000) return;
  _lastAuthGuardWarnAt = now;
  console.warn(`[Auth] ${label}:`, err?.code || err?.message || err || 'quota/offline fallback');
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<Profile | null>(() => {
    try {
      const cached = localStorage.getItem('cached_auth_profile');
      return cached ? JSON.parse(cached) : null;
    } catch (e) {
      return null;
    }
  });
  const [company, setCompany] = useState<CompanyData | null>(() => {
    try {
      const cached = localStorage.getItem('cached_auth_company');
      return cached ? JSON.parse(cached) : null;
    } catch (e) {
      return null;
    }
  });
  const [rolePermissions, setRolePermissions] = useState<Record<string, string[]> | null>(() => {
    try {
      const cached = localStorage.getItem('cached_role_permissions');
      if (!cached) return null;
      const permCompId = localStorage.getItem('cached_role_permissions_company_id');
      const cRaw = localStorage.getItem('cached_auth_company');
      const cachedCompId = cRaw ? JSON.parse(cRaw)?.id : null;
      if (permCompId && cachedCompId && permCompId !== cachedCompId) {
        return null;
      }
      return JSON.parse(cached);
    } catch (e) {
      return null;
    }
  });
  const [loading, setLoading] = useState(() => {
    // If we have cached profile & company, start immediately without blocking UI
    try {
      const hasCached = !!(localStorage.getItem('cached_auth_profile') && localStorage.getItem('cached_auth_company'));
      return !hasCached;
    } catch (e) {
      return true;
    }
  });

  const isFounder = isVerifiedFounderIdentity(firebaseUser, user);
  const isMarketingManager = String(user?.role || '').trim().toLowerCase() === 'marketing manager';
  const isSuperAdmin = isFounder;
  const isAdmin = isAdminRole(user?.role) || isSuperAdmin;

  const autoResetTriggeredCycleRef = React.useRef<Record<string, number>>({});
  const [pendingAutoQuotaReset, setPendingAutoQuotaReset] = useState<{
    companyId: string;
    resetTime: number;
  } | null>(null);

  useEffect(() => {
    if (!pendingAutoQuotaReset) return;
    const { companyId, resetTime } = pendingAutoQuotaReset;
    if (autoResetTriggeredCycleRef.current[companyId] === resetTime) {
      setPendingAutoQuotaReset(null);
      return;
    }
    autoResetTriggeredCycleRef.current[companyId] = resetTime;
    setPendingAutoQuotaReset(null);
    erpService
      .resetCompanyQuota(companyId, resetTime, {
        isAutoReset: true,
        syncUsersFirestore: false,
      })
      .catch(err => {
        if (isQuotaErrorLike(err)) activateResourceExhaustedCooldown(`companies/${companyId}`);
        warnAuthGuardOnce('background quota reset skipped', err);
      });
  }, [pendingAutoQuotaReset]);

  useEffect(() => {
    const handleQuotaResetSuccess = (e: Event) => {
      const detail = (e as CustomEvent)?.detail || {};
      const targetCompanyId = detail.companyId;
      const resetTs = detail.resetTimestamp || Date.now();
      setCompany((prev) => {
        if (!prev || (targetCompanyId && prev.id !== targetCompanyId)) return prev;
        return {
          ...prev,
          quotaUsed: 0,
          quotaReads: 0,
          quotaWrites: 0,
          quotaDeletes: 0,
          quotaLastReset: resetTs,
          quotaLastResetDateStr: new Date(resetTs).toISOString(),
        };
      });
      setUser((prev) => (prev ? { ...prev, quotaUsed: 0 } : prev));
    };
    window.addEventListener('company_quota_reset_success', handleQuotaResetSuccess);
    return () => window.removeEventListener('company_quota_reset_success', handleQuotaResetSuccess);
  }, []);

  const hasPermission = (featureId: string) => {
    if (isSuperAdmin || isAdmin) return true;
    if (!user) return false;
    
    // Check if role has permission in the company settings (case-insensitive lookup)
    if (rolePermissions) {
      const exactList = rolePermissions[user.role];
      if (exactList && exactList.includes(featureId)) return true;
      const roleLower = String(user.role || '').toLowerCase();
      if (roleLower) {
        const matchedKey = Object.keys(rolePermissions).find((k) => k.toLowerCase() === roleLower);
        if (matchedKey && rolePermissions[matchedKey]?.includes(featureId)) return true;
      }
    }
    
    // Fallback to explicit user permissions if any
    return user.permissions?.includes(featureId) || false;
  };

  useEffect(() => {
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      try {
        const visitor = JSON.parse(localStorage.getItem('erp_demo_visitor') || '{}');
        const demoNow = new Date().toISOString();
        setUser({
          uid: 'demo_user_uid',
          email: visitor.email || 'demo@visitor.com',
          displayName: visitor.name || 'Demo Visitor',
          role: 'Admin',
          companyId: 'demo_company_id',
          accountCreatedAt: demoNow,
          lastLoginAt: demoNow,
          status: 'active',
          emailVerified: true,
        });
        setCompany({
          id: 'demo_company_id',
          name: visitor.companyName || 'Demo Enterprise',
          subscriptionStatus: 'trial',
          planType: 'free',
          expiryDate: '2030-12-31',
          isAccessEnabled: true,
          createdBy: 'demo_user_uid',
          ownerId: 'demo_user_uid',
          companyCreatedAt: demoNow,
          subscriptionStartDate: demoNow,
          subscriptionEndDate: '2030-12-31',
          financial_year_start: '2024-04-01',
          booksBeginningFrom: '2024-04-01',
          customLimits: {
            vouchers: 1000,
            items: 1000,
            ledgers: 1000,
            users: 5,
            godowns: 5
          }
        });
        setLoading(false);
      } catch (e) {
        console.error("Demo context setup error:", e);
      }
      return;
    }

    // Fallback safety timer: If offline or slow connection, ensure loading is dismissed if we have cached data
    const fallbackTimer = setTimeout(() => {
      setLoading(false);
    }, 4000);

    let unsubProfile: (() => void) | null = null;
    let unsubCompany: (() => void) | null = null;
    let unsubPermissions: (() => void) | null = null;
    let activeCompanyListenerId: string | null = null;
    let latestProfile: Profile | null = null;

    const cleanupCompanyListeners = () => {
      if (unsubCompany) { unsubCompany(); unsubCompany = null; }
      if (unsubPermissions) { unsubPermissions(); unsubPermissions = null; }
      activeCompanyListenerId = null;
    };

    const unsubscribe = onAuthStateChanged(auth, async (fUser) => {
      setFirebaseUser(fUser);
      
      if (unsubProfile) { unsubProfile(); unsubProfile = null; }
      cleanupCompanyListeners();
      latestProfile = null;

      if (fUser) {
        if (isOfflineOrQuotaCooldown()) {
          warnAuthGuardOnce('profile/company listeners skipped (offline/cooldown)');
          try {
            const pRaw = localStorage.getItem('cached_auth_profile');
            if (pRaw) {
              const parsedProfile = JSON.parse(pRaw);
              if (parsedProfile && parsedProfile.uid === fUser.uid) {
                setUser(prev => prev || parsedProfile);
                const cRaw = localStorage.getItem('cached_auth_company');
                if (cRaw) {
                  const parsedCompany = JSON.parse(cRaw);
                  if (parsedCompany && (!parsedProfile.companyId || parsedCompany.id === parsedProfile.companyId)) {
                    setCompany(prev => prev || parsedCompany);
                  }
                }
                const rRaw = localStorage.getItem('cached_role_permissions');
                const rCompId = localStorage.getItem('cached_role_permissions_company_id');
                if (rRaw && parsedProfile.companyId && rCompId === parsedProfile.companyId) {
                  setRolePermissions(prev => prev || JSON.parse(rRaw));
                }
              } else {
                localStorage.removeItem('cached_auth_profile');
                localStorage.removeItem('cached_auth_company');
                localStorage.removeItem('cached_role_permissions');
                localStorage.removeItem('cached_role_permissions_company_id');
              }
            }
          } catch {}
          setLoading(false);
          return;
        }
        // Listen to user profile changes
        const userRef = doc(db, 'users', fUser.uid);
        unsubProfile = onSnapshot(userRef, async (docSnap) => {
          const isDocFromCache = Boolean(docSnap.metadata?.fromCache);
          try {
            if (docSnap.exists()) {
              const rawUserData = docSnap.data() as Profile;
              const accountDateInfo = erpService.resolveUserAccountDates(rawUserData, fUser);
              const userData: Profile = {
                ...rawUserData,
                accountCreatedAt: accountDateInfo.accountCreatedAt,
                lastLoginAt: accountDateInfo.lastLoginAt,
                emailVerified: accountDateInfo.emailVerified,
                status: accountDateInfo.status,
              };
              if (isFounderRole(userData.role) && !isVerifiedFounderIdentity(fUser, userData)) {
                // Sanitize locally inside snapshot handler; never perform raw writes inside onSnapshot
                userData.role = 'Admin';
              }
              latestProfile = userData;
              setUser(userData);
              try {
                localStorage.setItem('cached_auth_profile', JSON.stringify(userData));
              } catch (e) {}

              const nextCompanyId = userData.companyId || null;

              if (nextCompanyId !== activeCompanyListenerId) {
                const isCompanySwitch = activeCompanyListenerId !== null && activeCompanyListenerId !== nextCompanyId;
                cleanupCompanyListeners();
                // Immediately clear stale cross-company state before attaching the new company's listeners
                if (isCompanySwitch) {
                  setCompany(null);
                  setRolePermissions(null);
                  try {
                    localStorage.removeItem('cached_auth_company');
                    localStorage.removeItem('cached_role_permissions');
                    localStorage.removeItem('cached_role_permissions_company_id');
                  } catch {}
                }

                if (nextCompanyId) {
                  activeCompanyListenerId = nextCompanyId;
                  if (isOfflineOrQuotaCooldown()) {
                    try {
                      const cRaw = localStorage.getItem('cached_auth_company');
                      if (cRaw) {
                        const parsedComp = JSON.parse(cRaw);
                        if (parsedComp?.id === nextCompanyId) {
                          setCompany(parsedComp);
                        }
                      }
                      const rRaw = localStorage.getItem('cached_role_permissions');
                      const rCompId = localStorage.getItem('cached_role_permissions_company_id');
                      if (rRaw && !isCompanySwitch && rCompId === nextCompanyId) {
                        setRolePermissions(prev => prev || JSON.parse(rRaw));
                      }
                    } catch {}
                    setLoading(false);
                    return;
                  }
                  // Background preload essential collections (ledgers, items, godowns, etc.) once per companyId
                  erpService.preloadCompanyData(nextCompanyId).catch(() => {});

                  const companyRef = doc(db, 'companies', nextCompanyId);
                  unsubCompany = onSnapshot(companyRef, (compSnap) => {
                    const isCompFromCache = Boolean(compSnap.metadata?.fromCache);
                    const activeUser = latestProfile || userData;
                    if (compSnap.exists()) {
                      const rawCompData = compSnap.data() as CompanyData;
                      const periodInfo = erpService.resolveCompanyPeriodInfo(rawCompData);
                      const compData: CompanyData = {
                        ...rawCompData,
                        companyCreatedAt: periodInfo.companyCreatedAt,
                        subscriptionStartDate: periodInfo.subscriptionStartDate,
                        subscriptionEndDate: periodInfo.subscriptionEndDate,
                        booksBeginningFrom: rawCompData.booksBeginningFrom || rawCompData.financial_year_start || undefined,
                      };
                      
                      // Handle remote force refresh signal
                      if (compData.forceRefreshAt && compData.forceRefreshAt > appLoadedAt) {
                        console.log("[REFRESH] Force refresh signal received:", compData.forceRefreshAt);
                        window.location.reload();
                        return;
                      }

                      // Deliver instant in-app popup when Founder approves/rejects a limit request (0 extra listeners)
                      const lastDecision = compData.limitRequestAccess?.lastDecision;
                      if (!isCompFromCache && lastDecision?.decisionId && typeof window !== 'undefined') {
                        const legacySeenKey = `tallyflow_seen_limit_decisions_${nextCompanyId}`;
                        const userSeenKey = activeUser?.uid
                          ? `tallyflow_seen_limit_decisions_${nextCompanyId}_${activeUser.uid}`
                          : legacySeenKey;
                        const readSeen = (key: string): string[] => {
                          try {
                            const raw = localStorage.getItem(key);
                            const parsed = raw ? JSON.parse(raw) : [];
                            return Array.isArray(parsed) ? parsed.map((x) => String(x)) : [];
                          } catch {
                            return [];
                          }
                        };
                        const seenIds = new Set<string>([
                          ...readSeen(legacySeenKey),
                          ...readSeen(userSeenKey),
                        ]);
                        const reqToken = lastDecision.requestId ? `req:${lastDecision.requestId}` : '';
                        const alreadySeen =
                          seenIds.has(String(lastDecision.decisionId)) ||
                          Boolean(reqToken && seenIds.has(reqToken));

                        const decidedMs = Date.parse(String(lastDecision.decidedAt || ''));
                        const isFresh =
                          Number.isFinite(decidedMs) && Date.now() - decidedMs <= 24 * 60 * 60 * 1000;

                        if (!alreadySeen && isFresh) {
                          const win = window as Window & {
                            __pendingLimitDecision?: { companyId: string; decision: any };
                            __dispatchedLimitDecisionIds?: Record<string, true>;
                          };
                          win.__dispatchedLimitDecisionIds = win.__dispatchedLimitDecisionIds || {};
                          const dispatchKey = `${nextCompanyId}:${activeUser?.uid || ''}:${lastDecision.decisionId}`;
                          if (!win.__dispatchedLimitDecisionIds[dispatchKey]) {
                            win.__dispatchedLimitDecisionIds[dispatchKey] = true;
                            erpService.invalidateLimitUpgradeCaches(nextCompanyId, false);
                            erpService._clearNotificationsCache();
                            emitNotificationsChanged();
                          }
                          // Queue so LimitDecisionBanner picks it up even if it mounts after this snapshot
                          win.__pendingLimitDecision = {
                            companyId: nextCompanyId,
                            decision: lastDecision,
                          };
                          window.dispatchEvent(
                            new CustomEvent('erp:limit-decision', {
                              detail: { companyId: nextCompanyId, decision: lastDecision },
                            })
                          );
                        }
                      }

                      const mostRecentResetTime = erpService.getQuotaResetWindow(new Date()).mostRecentReset.getTime();
                      const lastReset = compData.quotaLastReset || 0;
                      const isAuthoritativeServerSnap = !isCompFromCache && !isOfflineOrQuotaCooldown();
                      const canResetCompanyQuota =
                        isFounderRole(activeUser.role) ||
                        isAdminRole(activeUser.role) ||
                        isVerifiedFounderIdentity(fUser, activeUser);
                      if (lastReset < mostRecentResetTime) {
                        const updatedComp = {
                          ...compData,
                          quotaUsed: 0,
                          quotaReads: 0,
                          quotaWrites: 0,
                          quotaDeletes: 0,
                          quotaLastReset: mostRecentResetTime,
                          quotaLastResetDateStr: new Date(mostRecentResetTime).toISOString()
                        };
                        if (isAuthoritativeServerSnap && canResetCompanyQuota) {
                          setCompany(updatedComp);
                          try {
                            localStorage.setItem('cached_auth_company', JSON.stringify(updatedComp));
                            localStorage.removeItem('company_quota_exceeded');
                          } catch (e) {}
                          if (autoResetTriggeredCycleRef.current[nextCompanyId] !== mostRecentResetTime) {
                            setPendingAutoQuotaReset({
                              companyId: nextCompanyId,
                              resetTime: mostRecentResetTime,
                            });
                          }
                        } else {
                          // Do NOT wipe quota locks or trigger remote resets from cached/offline/non-admin snapshots
                          setCompany(compData);
                        }
                      } else {
                        const limitVal = compData.quotaLimit !== undefined ? Number(compData.quotaLimit) : 10000;
                        const isUnlimited = limitVal === -1;
                        const sanitizedUsed = isUnlimited ? (compData.quotaUsed || 0) : (compData.quotaUsed !== undefined ? Math.min(limitVal, compData.quotaUsed) : 0);
                        const sanitizedComp = {
                          ...compData,
                          quotaLimit: limitVal,
                          quotaUsed: sanitizedUsed
                        };
                        setCompany(sanitizedComp);
                        try {
                          localStorage.setItem('cached_auth_company', JSON.stringify(sanitizedComp));
                        } catch (e) {}
                        const isUserExceeded = !isUnlimited && activeUser.quotaLimit !== undefined && activeUser.quotaLimit !== -1 && activeUser.quotaUsed !== undefined && activeUser.quotaUsed >= activeUser.quotaLimit;
                        const isExceeded = (localStorage.getItem('erp_is_demo_mode') !== 'true') && 
                          !isFounderRole(activeUser.role) &&
                          !isVerifiedFounderIdentity(fUser, activeUser) &&
                          !isUnlimited &&
                          ((compData.quotaUsed !== undefined && compData.quotaUsed >= limitVal) || isUserExceeded);
                        if (isExceeded) {
                          localStorage.setItem('company_quota_exceeded', 'true');
                        } else if (isAuthoritativeServerSnap && !erpService.isQuotaCooldownActive()) {
                          localStorage.removeItem('company_quota_exceeded');
                        }
                      }
                    } else if (!isCompFromCache && !isOfflineOrQuotaCooldown()) {
                      setCompany(null);
                      if (!erpService.isQuotaCooldownActive()) {
                        localStorage.removeItem('company_quota_exceeded');
                      }
                    }
                    setLoading(false);
                  }, (err) => {
                    if (isQuotaErrorLike(err)) {
                      activateResourceExhaustedCooldown(`companies/${nextCompanyId}`);
                      warnAuthGuardOnce('company listener paused (quota)', err);
                      if (unsubCompany) { try { unsubCompany(); } catch {} unsubCompany = null; }
                    } else if (isQuotaOrPermissionError(err)) {
                      warnAuthGuardOnce('company listener paused (permission)', err);
                      if (unsubCompany) { try { unsubCompany(); } catch {} unsubCompany = null; }
                    } else {
                      console.warn("Company snapshot notice:", err);
                    }
                    setLoading(false);
                  });

                  // Listen to role permissions
                  const permsRef = doc(db, 'settings', nextCompanyId, 'config', 'role_permissions');
                  unsubPermissions = onSnapshot(permsRef, (permsSnap) => {
                    const isPermsFromCache = Boolean(permsSnap.metadata?.fromCache);
                    if (permsSnap.exists()) {
                      const perms = permsSnap.data() as Record<string, string[]>;
                      setRolePermissions(perms);
                      try {
                        localStorage.setItem('cached_role_permissions', JSON.stringify(perms));
                        localStorage.setItem('cached_role_permissions_company_id', nextCompanyId);
                      } catch (e) {}
                    } else if (!isPermsFromCache && !isOfflineOrQuotaCooldown()) {
                      setRolePermissions(null);
                      try {
                        localStorage.removeItem('cached_role_permissions');
                        localStorage.removeItem('cached_role_permissions_company_id');
                      } catch (e) {}
                    }
                  }, (error) => {
                    if (isQuotaErrorLike(error)) {
                      activateResourceExhaustedCooldown(`settings/${nextCompanyId}/config/role_permissions`);
                      warnAuthGuardOnce('permissions listener paused (quota)', error);
                      if (unsubPermissions) { try { unsubPermissions(); } catch {} unsubPermissions = null; }
                    } else if (isQuotaOrPermissionError(error)) {
                      warnAuthGuardOnce('permissions listener paused (permission)', error);
                      if (unsubPermissions) { try { unsubPermissions(); } catch {} unsubPermissions = null; }
                    } else {
                      console.warn("Permissions snapshot notice:", error);
                    }
                  });
                } else {
                  console.warn("User profile exists but companyId is missing");
                  setCompany(null);
                  setRolePermissions(null);
                  setLoading(false);
                }
              }

            } else if (!isDocFromCache && !isOfflineOrQuotaCooldown()) {
              cleanupCompanyListeners();
              latestProfile = null;
              // PROFILE RECOVERY: If the user profile is missing, attempt to find their company.
              console.log("Profile missing, attempting recovery for UID:", fUser.uid);
              try {
                let companyId = '';
                let role: UserRole = 'Admin';
                let quotaLimit: number | undefined = undefined;
                let quotaUsed: number | undefined = undefined;

                // 0. Try to match existing user doc by email (e.g. invited user or admin pre-creation)
                if (fUser.email) {
                  try {
                    const emailQ = query(collection(db, 'users'), where('email', '==', fUser.email.toLowerCase().trim()), limit(1));
                    const emailSnap = await getDocs(emailQ);
                    if (!emailSnap.empty) {
                      const matchData = emailSnap.docs[0].data() as any;
                      if (matchData.companyId) companyId = matchData.companyId;
                      if (matchData.role) role = matchData.role;
                      if (matchData.quotaLimit !== undefined) quotaLimit = Number(matchData.quotaLimit);
                      if (matchData.quotaUsed !== undefined) quotaUsed = Number(matchData.quotaUsed);
                      console.log("Found existing user profile match by email for:", fUser.email, "companyId:", companyId);
                    }
                  } catch (e) {
                    console.warn("Email match query note:", e);
                  }
                }

                if (!companyId) {
                  // 1. Try to find a company where this user is the owner
                  const ownerQuery = query(collection(db, 'companies'), where('ownerId', '==', fUser.uid), limit(1));
                  const ownerSnap = await getDocs(ownerQuery);
                  
                  if (!ownerSnap.empty) {
                    companyId = ownerSnap.docs[0].id;
                    console.log("Found company by ownerId:", companyId);
                  } else {
                    // 2. Try by createdBy
                    const creatorQuery = query(collection(db, 'companies'), where('createdBy', '==', fUser.uid), limit(1));
                    const creatorSnap = await getDocs(creatorQuery);
                    if (!creatorSnap.empty) {
                      companyId = creatorSnap.docs[0].id;
                      console.log("Found company by createdBy:", companyId);
                    }
                  }
                }

                // Special handling for verified Founder only
                const isFounderEmail = isVerifiedFounderIdentity(fUser);
                if (isFounderEmail) {
                  role = 'Founder';
                  // Use a specific query or limit if searching for a company
                  if (!companyId) {
                    const companyQuery = query(collection(db, 'companies'), limit(1));
                    const companySnap = await getDocs(companyQuery);
                    if (!companySnap.empty) {
                      companyId = companySnap.docs[0].id;
                      console.log("Found fallback company for founder:", companyId);
                    } else {
                      companyId = 'placeholder';
                    }
                  }
                }

                if (companyId) {
                  const newProfile: Profile = {
                    uid: fUser.uid,
                    email: fUser.email || '',
                    displayName: fUser.displayName || (isFounderEmail ? 'Founder' : (fUser.email?.split('@')[0] || 'User')),
                    companyId: companyId,
                    role: role,
                    ...(quotaLimit !== undefined ? { quotaLimit } : {}),
                    ...(quotaUsed !== undefined ? { quotaUsed } : { quotaUsed: 0 })
                  };
                  
                  await setDoc(userRef, {
                    ...newProfile,
                    createdAt: new Date().toISOString()
                  });
                  console.log("Profile recovered and saved for UID:", fUser.uid);
                } else {
                  console.log("No company found for user, recovery skipped.");
                  setUser(null);
                  setCompany(null);
                  setLoading(false);
                }
              } catch (err) {
                if (isQuotaErrorLike(err)) {
                  activateResourceExhaustedCooldown(`users/${fUser.uid}`);
                  warnAuthGuardOnce('profile recovery paused (quota); keeping cached session', err);
                  setLoading(false);
                  return;
                }
                if (isQuotaOrPermissionError(err)) {
                  warnAuthGuardOnce('profile recovery paused (permission); keeping cached session', err);
                  setLoading(false);
                  return;
                }
                console.warn("Profile recovery failed:", err);
                setUser(null);
                setCompany(null);
                setLoading(false);
              }
            } else {
              // Offline, cooldown active, or fromCache miss: keep cached session intact without querying Firestore
              warnAuthGuardOnce('profile recovery skipped (fromCache/offline/cooldown)');
              setLoading(false);
            }
          } catch (err) {
            if (isQuotaErrorLike(err)) {
              activateResourceExhaustedCooldown(`users/${fUser.uid}`);
              warnAuthGuardOnce('profile processing paused (quota)', err);
            } else {
              console.warn("Profile snapshot processing notice:", err);
            }
            setLoading(false);
          }
        }, (error) => {
          if (isQuotaErrorLike(error)) {
            activateResourceExhaustedCooldown(`users/${fUser.uid}`);
            warnAuthGuardOnce('profile listener paused (quota)', error);
            if (unsubProfile) { try { unsubProfile(); } catch {} unsubProfile = null; }
          } else if (isQuotaOrPermissionError(error)) {
            warnAuthGuardOnce('profile listener paused (permission)', error);
            if (unsubProfile) { try { unsubProfile(); } catch {} unsubProfile = null; }
          } else {
            console.warn("Auth profile snapshot notice:", error);
          }
          setLoading(false);
        });
      } else {
        setUser(null);
        setCompany(null);
        setRolePermissions(null);
        setLoading(false);
      }
    });

    return () => {
      clearTimeout(fallbackTimer);
      unsubscribe();
      if (unsubProfile) unsubProfile();
      if (unsubCompany) unsubCompany();
      if (unsubPermissions) unsubPermissions();
    };
  }, []);

  const logout = async () => {
    localStorage.removeItem('cached_auth_profile');
    localStorage.removeItem('cached_auth_company');
    localStorage.removeItem('cached_role_permissions');
    localStorage.removeItem('cached_role_permissions_company_id');
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      localStorage.removeItem('erp_is_demo_mode');
      localStorage.removeItem('erp_demo_visitor');
      localStorage.removeItem('erp_demo_db');
      localStorage.removeItem('erp_demo_db_initialized');
      setUser(null);
      setCompany(null);
      setRolePermissions(null);
      window.location.href = '/';
      return;
    }
    await signOut(auth);
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      company,
      rolePermissions,
      firebaseUser, 
      logout, 
      loading, 
      isAdmin,
      isFounder,
      isMarketingManager,
      isSuperAdmin,
      hasPermission
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
