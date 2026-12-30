import { useState, useEffect, useMemo } from 'react';
import { db } from '../firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { useLanguage } from '../contexts/LanguageContext';
import {
  isQuotaErrorLike,
  isResourceExhaustedCooldownActive,
  activateResourceExhaustedCooldown,
} from '../services/erpService';

// Simple global cache to share listeners for the same pageId across components
const contentCache: Record<string, any> = {};
const listeners: Record<string, {
  unsub: () => void,
  subscribers: Set<(data: any) => void>
}> = {};

function isSiteContentNetworkBlocked(): boolean {
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
    if (isResourceExhaustedCooldownActive()) return true;
    const cooldownUntil = Number(localStorage.getItem('erp_quota_cooldown_until') || '0');
    if (Number.isFinite(cooldownUntil) && cooldownUntil > Date.now()) return true;
    return false;
  } catch {
    return false;
  }
}

function readInitialSiteContent(pageId: string): any | null {
  if (contentCache[pageId]) return contentCache[pageId];
  try {
    const persisted = localStorage.getItem(`swr_site_content_${pageId}`);
    if (persisted) {
      const data = JSON.parse(persisted);
      contentCache[pageId] = data;
      return data;
    }
  } catch (e) {}
  return null;
}

export function updateSiteContentMemoryCache(pageId: string, content: any) {
  const data = { pageId, content, updatedAt: new Date().toISOString() };
  contentCache[pageId] = data;
  try {
    localStorage.setItem(`swr_site_content_${pageId}`, JSON.stringify(data));
  } catch (e) {}
  if (listeners[pageId]) {
    listeners[pageId].subscribers.forEach(cb => cb(data));
  }
}

export function useSiteContent(pageId: string, defaultContent: any) {
  const { language } = useLanguage();

  const [rawData, setRawData] = useState<any>(() => readInitialSiteContent(pageId));
  const [loading, setLoading] = useState<boolean>(() => {
    const initial = readInitialSiteContent(pageId);
    return !initial && !isSiteContentNetworkBlocked();
  });

  // Listener lifecycle strictly depends on pageId (NEVER language toggles)
  useEffect(() => {
    let active = true;
    const cached = readInitialSiteContent(pageId);
    if (cached) {
      setRawData(cached);
      setLoading(false);
    } else {
      setRawData(null);
    }

    if (isSiteContentNetworkBlocked()) {
      setLoading(false);
      return () => {
        active = false;
      };
    }

    const updateSubscriber = (data: any) => {
      if (!active) return;
      setRawData(data || {});
      setLoading(false);
    };

    if (!listeners[pageId]) {
      const subscribers = new Set<(data: any) => void>();
      subscribers.add(updateSubscriber);

      let detached = false;
      let unsub: (() => void) | null = null;
      unsub = onSnapshot(doc(db, 'site_content', pageId), (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          contentCache[pageId] = data;
          try {
            localStorage.setItem(`swr_site_content_${pageId}`, JSON.stringify(data));
          } catch (e) {}
          subscribers.forEach(cb => cb(data));
        } else {
          subscribers.forEach(cb => cb({}));
        }
      }, (error: any) => {
        const errCode = String(error?.code || '').toLowerCase();
        const isQuota = isQuotaErrorLike(error);
        if (isQuota) {
          activateResourceExhaustedCooldown(`site_content/${pageId}`);
        }
        if (isQuota || errCode === 'permission-denied') {
          if (!detached) {
            detached = true;
            if (unsub) {
              try { unsub(); } catch {}
              unsub = null;
            }
            delete listeners[pageId];
          }
          if (errCode === 'permission-denied') {
            console.warn(`Site content listener paused (permission-denied) for ${pageId}.`);
          }
        } else {
          console.error(`Error listening to content for ${pageId}:`, error);
        }
        subscribers.forEach(cb => cb(contentCache[pageId] || {}));
      });

      if (!detached && unsub) {
        listeners[pageId] = { unsub, subscribers };
      }
    } else {
      listeners[pageId].subscribers.add(updateSubscriber);
      if (contentCache[pageId]) {
        updateSubscriber(contentCache[pageId]);
      }
    }

    return () => {
      active = false;
      if (listeners[pageId]) {
        listeners[pageId].subscribers.delete(updateSubscriber);
        if (listeners[pageId].subscribers.size === 0) {
          try { listeners[pageId].unsub(); } catch {}
          delete listeners[pageId];
        }
      }
    };
  }, [pageId]);

  const content = useMemo(() => {
    if (!rawData) return defaultContent;
    const languageContent = rawData[`content_${language}`] || rawData.content || {};
    return { ...defaultContent, ...languageContent };
  }, [rawData, language, defaultContent]);

  return { content, loading };
}

