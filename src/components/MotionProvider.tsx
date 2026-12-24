'use client';

import { useEffect } from 'react';

/**
 * Keeps the simplified 3-link header navigation synced with the active player view.
 * Zero decorative entrance animations.
 */
export default function MotionProvider() {
  useEffect(() => {
    const syncTopNavActive = () => {
      const activeMobileBtn = document.querySelector('.mobile-nav-btn.active') as HTMLElement | null;
      const activeKey = activeMobileBtn?.dataset.mnav || 'home';
      document.body.dataset.activeView = activeKey;
      document.querySelectorAll('.top-nav-tab').forEach(tab => {
        const el = tab as HTMLElement;
        if (!el.dataset.topnav) return;
        el.classList.toggle('active', el.dataset.topnav === activeKey);
      });
    };

    const mainContentEl = document.getElementById('mainContent');
    const mainObserver = mainContentEl
      ? new MutationObserver(() => {
          syncTopNavActive();
        })
      : null;

    if (mainContentEl && mainObserver) {
      mainObserver.observe(mainContentEl, { childList: true });
      syncTopNavActive();
    }

    const mobileNav = document.querySelector('.mobile-nav');
    const navObserver = mobileNav ? new MutationObserver(() => syncTopNavActive()) : null;
    if (mobileNav && navObserver) {
      navObserver.observe(mobileNav, { attributes: true, subtree: true, attributeFilter: ['class'] });
    }

    return () => {
      mainObserver?.disconnect();
      navObserver?.disconnect();
    };
  }, []);

  return null;
}
