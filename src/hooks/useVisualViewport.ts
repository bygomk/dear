import { useEffect, useLayoutEffect, useState } from 'react';

export interface VisualViewportState {
  height: number | null;
  offsetTop: number;
  isKeyboardOpen: boolean;
  fullCoverHeight: number | null;
}

function detectIosStandaloneCoverHeight(isKeyboardOpen: boolean): number | null {
  if (isKeyboardOpen || typeof window === 'undefined' || typeof navigator === 'undefined') {
    return null;
  }
  const isIos =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!isIos) return null;

  const isStandalone =
    Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone) ||
    Boolean(window.matchMedia?.('(display-mode: standalone)').matches) ||
    Boolean(window.matchMedia?.('(display-mode: fullscreen)').matches);
  if (!isStandalone) return null;

  const isLandscape = window.innerWidth > window.innerHeight;
  const expectedScreenWidth = isLandscape
    ? Math.max(window.screen.width, window.screen.height)
    : Math.min(window.screen.width, window.screen.height);
  const expectedScreenHeight = isLandscape
    ? Math.min(window.screen.width, window.screen.height)
    : Math.max(window.screen.width, window.screen.height);

  const widthMatches = Math.abs(window.innerWidth - expectedScreenWidth) <= 6;
  const heightGap = expectedScreenHeight - window.innerHeight;
  if (
    widthMatches &&
    window.innerHeight >= 320 &&
    expectedScreenHeight >= 480 &&
    expectedScreenHeight <= 1600 &&
    heightGap >= -4 &&
    heightGap <= 110
  ) {
    return expectedScreenHeight;
  }
  return null;
}

/**
 * Tracks window.visualViewport height and offsetTop so mobile Safari / Chrome
 * keep the typewriter carriage bar, lamp, and active line pinned cleanly above
 * the virtual keyboard instead of sliding underneath it.
 */
export function useVisualViewport(): VisualViewportState {
  const [state, setState] = useState<VisualViewportState>(() => ({
    height: null,
    offsetTop: 0,
    isKeyboardOpen: false,
    fullCoverHeight: detectIosStandaloneCoverHeight(false),
  }));

  useLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    if (state.fullCoverHeight && !state.isKeyboardOpen) {
      document.documentElement.style.setProperty(
        '--app-cover-height',
        `${state.fullCoverHeight}px`
      );
      document.documentElement.setAttribute('data-ios-cover', 'true');
    } else {
      document.documentElement.style.removeProperty('--app-cover-height');
      document.documentElement.removeAttribute('data-ios-cover');
    }
  }, [state.fullCoverHeight, state.isKeyboardOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    if (!vv) return;

    let baselineHeight = Math.max(window.innerHeight, vv.height);
    const settleTimers: number[] = [];
    let rafUpdateId: number | null = null;

    const clearSettleTimers = () => {
      while (settleTimers.length > 0) {
        const id = settleTimers.pop();
        if (id !== undefined) window.clearTimeout(id);
      }
      if (rafUpdateId !== null) {
        window.cancelAnimationFrame(rafUpdateId);
        rafUpdateId = null;
      }
    };

    const update = () => {
      // Prevent iOS Safari from leaving the underlying layout document scrolled off-top.
      // When resetting scroll, schedule a post-frame update so vv.offsetTop isn't read stale.
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
        if (rafUpdateId === null) {
          rafUpdateId = window.requestAnimationFrame(() => {
            rafUpdateId = null;
            update();
          });
        }
      }

      const scale = vv.scale && vv.scale > 1.01 ? vv.scale : 1;
      const layoutVisibleHeight = vv.height * scale;

      // Refresh baseline when keyboard is clearly closed (e.g. orientation change)
      if (layoutVisibleHeight > baselineHeight - 40) {
        baselineHeight = Math.max(window.innerHeight, layoutVisibleHeight);
      }
      const keyboardHeight = baselineHeight - layoutVisibleHeight;
      const isKeyboardOpen = keyboardHeight > 120;

      const nextHeight = Math.max(240, Math.round(layoutVisibleHeight));
      const nextOffsetTop = Math.max(0, Math.round(vv.offsetTop * scale));
      const nextFullCoverHeight = detectIosStandaloneCoverHeight(isKeyboardOpen);

      setState((prev) =>
        prev.height === nextHeight &&
        prev.offsetTop === nextOffsetTop &&
        prev.isKeyboardOpen === isKeyboardOpen &&
        prev.fullCoverHeight === nextFullCoverHeight
          ? prev
          : {
              height: nextHeight,
              offsetTop: nextOffsetTop,
              isKeyboardOpen,
              fullCoverHeight: nextFullCoverHeight,
            }
      );
    };

    const scheduleSettleUpdates = () => {
      update();
      clearSettleTimers();
      for (const delay of [40, 120, 240, 380, 560, 800]) {
        settleTimers.push(window.setTimeout(update, delay));
      }
    };

    const handleOrientationChange = () => {
      baselineHeight = Math.max(window.innerHeight, vv.height);
      scheduleSettleUpdates();
    };

    update();
    vv.addEventListener('resize', scheduleSettleUpdates);
    vv.addEventListener('scroll', update);
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', scheduleSettleUpdates);
    window.addEventListener('focusin', scheduleSettleUpdates);
    window.addEventListener('focusout', scheduleSettleUpdates);
    window.addEventListener('orientationchange', handleOrientationChange);

    return () => {
      clearSettleTimers();
      vv.removeEventListener('resize', scheduleSettleUpdates);
      vv.removeEventListener('scroll', update);
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', scheduleSettleUpdates);
      window.removeEventListener('focusin', scheduleSettleUpdates);
      window.removeEventListener('focusout', scheduleSettleUpdates);
      window.removeEventListener('orientationchange', handleOrientationChange);
    };
  }, []);

  return state;
}
