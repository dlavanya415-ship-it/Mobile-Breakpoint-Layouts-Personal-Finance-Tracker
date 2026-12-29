import {useEffect, useState} from 'react';
import type {BreakpointLabels} from '../config/env';

export type BreakpointTier = 'mobile' | 'tablet' | 'desktop';

export interface ViewportState {
  readonly tier: BreakpointTier;
  readonly label: string;
  readonly widthPx: number;
  readonly hasFineHover: boolean;
}

function readViewportState(labels: BreakpointLabels): ViewportState {
  if (typeof window === 'undefined') {
    return {
      tier: 'desktop',
      label: labels.desktop,
      widthPx: 1280,
      hasFineHover: true,
    };
  }

  const widthPx = window.innerWidth;
  const isDesktop = window.matchMedia('(min-width: 1024px)').matches;
  const isTablet = window.matchMedia('(min-width: 640px)').matches;
  const hasFineHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const tier: BreakpointTier = isDesktop ? 'desktop' : isTablet ? 'tablet' : 'mobile';
  const label = isDesktop ? labels.desktop : isTablet ? labels.tablet : labels.mobile;

  return {tier, label, widthPx, hasFineHover};
}

/**
 * Subscribe to the progressive 320px / 640px / 1024px breakpoints and
 * pointer/hover capability media queries defined in src/styles/layout.css.
 */
export function useViewportBreakpoint(labels: BreakpointLabels): ViewportState {
  const [state, setState] = useState<ViewportState>(() => readViewportState(labels));

  useEffect(() => {
    const tabletQuery = window.matchMedia('(min-width: 640px)');
    const desktopQuery = window.matchMedia('(min-width: 1024px)');
    const hoverQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

    const update = () => setState(readViewportState(labels));

    tabletQuery.addEventListener('change', update);
    desktopQuery.addEventListener('change', update);
    hoverQuery.addEventListener('change', update);
    window.addEventListener('resize', update);

    return () => {
      tabletQuery.removeEventListener('change', update);
      desktopQuery.removeEventListener('change', update);
      hoverQuery.removeEventListener('change', update);
      window.removeEventListener('resize', update);
    };
  }, [labels]);

  return state;
}
