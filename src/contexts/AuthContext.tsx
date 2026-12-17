import React, { createContext, useContext, useState, useEffect } from 'react';
import { auth, db } from '../firebase';
import { onAuthStateChanged, User as FirebaseUser, signOut } from 'firebase/auth';
import { doc, getDoc, onSnapshot, setDoc, updateDoc, getDocs, collection, query, where, limit } from 'firebase/firestore';
import { erpService } from '../services/erpService';

export type UserRole = 'Founder' | 'Marketing Manager' | 'Admin' | 'Manager' | 'Staff';

export interface Profile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  companyId: string;
  target_amount?: number;
  permissions?: string[];
  photoURL?: string;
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
      return cached ? JSON.parse(cached) : null;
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

  const isFounder = firebaseUser?.email?.toLowerCase() === 'sapientman46@gmail.com' ||
                    user?.email?.toLowerCase() === 'sapientman46@gmail.com' ||
                    (user?.role === 'Founder' && user?.email?.toLowerCase() === 'sapientman46@gmail.com');
  const isMarketingManager = user?.role === 'Marketing Manager';
  const isSuperAdmin = isFounder;
  const isAdmin = user?.role === 'Admin' || isSuperAdmin;

  const autoResetTriggeredCycleRef = React.useRef<Record<string, number>>({});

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
    
    // Check if role has permission in the company settings
    if (rolePermissions && rolePermissions[user.role]) {
      if (rolePermissions[user.role].includes(featureId)) return true;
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
        // Listen to user profile changes
        const userRef = doc(db, 'users', fUser.uid);
        unsubProfile = onSnapshot(userRef, async (docSnap) => {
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
              if (userData.role === 'Founder' && userData.email?.toLowerCase() !== 'sapientman46@gmail.com') {
                userData.role = 'Admin';
                updateDoc(userRef, { role: 'Admin' }).catch(err => console.error("Error sanitizing non-founder role:", err));
              }
              latestProfile = userData;
              setUser(userData);
              try {
                localStorage.setItem('cached_auth_profile', JSON.stringify(userData));
              } catch (e) {}

              const nextCompanyId = userData.companyId || null;

              if (nextCompanyId !== activeCompanyListenerId) {
                cleanupCompanyListeners();

                if (nextCompanyId) {
                  activeCompanyListenerId = nextCompanyId;
                  // Background preload essential collections (ledgers, items, godowns, etc.) once per companyId
                  erpService.preloadCompanyData(nextCompanyId).catch(() => {});

                  const companyRef = doc(db, 'companies', nextCompanyId);
                  unsubCompany = onSnapshot(companyRef, (compSnap) => {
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

                      const mostRecentResetTime = erpService.getQuotaResetWindow(new Date()).mostRecentReset.getTime();
                      const lastReset = compData.quotaLastReset || 0;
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
                        setCompany(updatedComp);
                        try {
                          localStorage.setItem('cached_auth_company', JSON.stringify(updatedComp));
                          localStorage.removeItem('company_quota_exceeded');
                        } catch (e) {}
                        if (autoResetTriggeredCycleRef.current[nextCompanyId] !== mostRecentResetTime) {
                          autoResetTriggeredCycleRef.current[nextCompanyId] = mostRecentResetTime;
                          erpService
                            .resetCompanyQuota(nextCompanyId, mostRecentResetTime, {
                              isAutoReset: true,
                              syncUsersFirestore: false,
                            })
                            .catch(err => {
                              console.error("[QUOTA] Background quota reset error:", err);
                            });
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
                          activeUser.role !== 'Founder' &&
                          activeUser.email?.toLowerCase() !== 'sapientman46@gmail.com' &&
                          !isUnlimited &&
                          ((compData.quotaUsed !== undefined && compData.quotaUsed >= limitVal) || isUserExceeded);
                        if (isExceeded) {
                          localStorage.setItem('company_quota_exceeded', 'true');
                        } else if (!erpService.isQuotaCooldownActive()) {
                          localStorage.removeItem('company_quota_exceeded');
                        }
                      }
                    } else {
                      setCompany(null);
                      if (!erpService.isQuotaCooldownActive()) {
                        localStorage.removeItem('company_quota_exceeded');
                      }
                    }
                    setLoading(false);
                  }, (err) => {
                    console.error("Company snapshot error:", err);
                    setLoading(false);
                  });

                  // Listen to role permissions
                  const permsRef = doc(db, 'settings', nextCompanyId, 'config', 'role_permissions');
                  unsubPermissions = onSnapshot(permsRef, (permsSnap) => {
                    if (permsSnap.exists()) {
                      const perms = permsSnap.data() as Record<string, string[]>;
                      setRolePermissions(perms);
                      try {
                        localStorage.setItem('cached_role_permissions', JSON.stringify(perms));
                      } catch (e) {}
                    } else {
                      setRolePermissions(null);
                    }
                  }, (error) => {
                    console.error("Permissions snapshot error:", error);
                  });
                } else {
                  console.warn("User profile exists but companyId is missing");
                  setCompany(null);
                  setRolePermissions(null);
                  setLoading(false);
                }
              }

            } else {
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
                  const ownerQuery = query(collection(db, 'companies'), where('ownerId', '==', fUser.uid));
                  const ownerSnap = await getDocs(ownerQuery);
                  
                  if (!ownerSnap.empty) {
                    companyId = ownerSnap.docs[0].id;
                    console.log("Found company by ownerId:", companyId);
                  } else {
                    // 2. Try by createdBy
                    const creatorQuery = query(collection(db, 'companies'), where('createdBy', '==', fUser.uid));
                    const creatorSnap = await getDocs(creatorQuery);
                    if (!creatorSnap.empty) {
                      companyId = creatorSnap.docs[0].id;
                      console.log("Found company by createdBy:", companyId);
                    }
                  }
                }

                // Special handling for Founder
                const isFounderEmail = fUser.email?.toLowerCase() === 'sapientman46@gmail.com';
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
                console.error("Profile recovery failed:", err);
                setUser(null);
                setCompany(null);
                setLoading(false);
              }
            }
          } catch (err) {
            console.error("Profile snapshot processing error:", err);
            setLoading(false);
          }
        }, (error) => {
          console.error("Auth profile snapshot error:", error);
          setLoading(false);
        });
      } else {
        setUser(null);
        setCompany(null);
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
    if (localStorage.getItem('erp_is_demo_mode') === 'true') {
      localStorage.removeItem('erp_is_demo_mode');
      localStorage.removeItem('erp_demo_visitor');
      localStorage.removeItem('erp_demo_db');
      localStorage.removeItem('erp_demo_db_initialized');
      setUser(null);
      setCompany(null);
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
