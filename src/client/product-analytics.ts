import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { recordProductEvent, type ProductAnalyticsSink, type ProductEventName } from '../shared/product-analytics.ts';

declare global {
  interface Window {
    __gatheringTestAnalytics?: ProductAnalyticsSink;
  }
}

export function recordBrowserProductEvent(name: ProductEventName) {
  if (import.meta.env.GATHERING_TEST_ANALYTICS === true) recordProductEvent(window.__gatheringTestAnalytics, name);
}

// The router keeps the entry key when AccessGate remounts the route after a session refresh.
const viewedEntries = new Set<string>();

export function useVisibleProductEvent(name: ProductEventName, ready: boolean) {
  const { key } = useLocation();
  const viewKey = key + ':' + name;
  useEffect(() => {
    if (import.meta.env.GATHERING_TEST_ANALYTICS !== true || !ready || viewedEntries.has(viewKey)) return;
    function recordVisibleView() {
      if (viewedEntries.has(viewKey) || document.visibilityState !== 'visible') return;
      viewedEntries.add(viewKey);
      recordBrowserProductEvent(name);
      document.removeEventListener('visibilitychange', recordVisibleView);
    }
    document.addEventListener('visibilitychange', recordVisibleView);
    recordVisibleView();
    return () => document.removeEventListener('visibilitychange', recordVisibleView);
  }, [name, ready, viewKey]);
}
