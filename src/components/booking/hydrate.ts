/**
 * Intent-based hydration entry for the booking wizard.
 *
 * The wizard is server-rendered (step 1 is fully readable/paintable with no
 * JS), but hydrating React on load cost ~87 KiB of JS and 350–630 ms of
 * throttled TBT on mobile Lighthouse (2026-12-25 audit) for a form most
 * visitors read before touching. booking.astro dynamic-imports this module
 * on the first intent signal (pointer/keyboard/scroll) and replays the
 * first click, so INP pays download+hydrate only once, overlapped with the
 * user's own reading time via chunk prefetch on scroll/hover.
 */
import { createElement } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { BookingWizard } from './BookingWizard';
import type { PublicServiceDto } from '../../domain/api/dto.types';

export interface BookingIslandProps {
  initialServices: PublicServiceDto[];
  preselectedSlug?: string | undefined;
  preselectedDevice?: string | undefined;
  preselectedCategory?: string | undefined;
}

export function hydrateBookingIsland(el: HTMLElement, props: BookingIslandProps): void {
  hydrateRoot(el, createElement(BookingWizard, props));
}
