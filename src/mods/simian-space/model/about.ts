/**
 * Canonical closed table of Simian Space About modal metadata and external destinations.
 * Pure model module: zero `io/`, `ui/`, `herdr`, or `gpui-kit` imports.
 */

import { ICONS } from './assets.ts';

export type AboutTargetId = 'about-home' | 'about-github' | 'about-x' | 'about-kofi';

export interface AboutLinkSpec {
  readonly id: AboutTargetId;
  readonly kind: 'signature' | 'row';
  readonly label: string;
  readonly detail: string | null;
  readonly url: string;
  readonly icon: string;
}

export interface AboutOpenError {
  readonly url: string;
  readonly message: string;
}

export const ABOUT_TRIGGER_ID = 'footer-about';
export const ABOUT_DIALOG_ID = 'about-dialog';
export const ABOUT_CLOSE_ID = 'about-close';
export const ABOUT_TITLE = 'About Simian Space';
export const ABOUT_CLOSE_LABEL = 'Close About';
export const ABOUT_BYLINE_PREFIX = 'Crafted with care by ';
export const ABOUT_BYLINE_BRAND = 'Simiancraft';

/** Closed, ordered list of every external destination shown in the About modal. */
export const ABOUT_LINKS: readonly AboutLinkSpec[] = [
  {
    id: 'about-home',
    kind: 'signature',
    label: `${ABOUT_BYLINE_PREFIX}${ABOUT_BYLINE_BRAND}`,
    detail: 'simiancraft.com',
    url: 'https://simiancraft.com',
    icon: ICONS.brandSimiancraft,
  },
  {
    id: 'about-github',
    kind: 'row',
    label: 'GitHub',
    detail: 'simiancraft/herdr',
    url: 'https://github.com/simiancraft/herdr',
    icon: ICONS.brandGithub,
  },
  {
    id: 'about-x',
    kind: 'row',
    label: 'X',
    detail: '@5imian',
    url: 'https://x.com/5imian',
    icon: ICONS.brandX,
  },
  {
    id: 'about-kofi',
    kind: 'row',
    label: 'Tip on Ko-fi',
    detail: null,
    url: 'https://ko-fi.com/the_simian0604',
    icon: ICONS.brandKofi,
  },
] as const;

const ABOUT_LINK_BY_ID: ReadonlyMap<AboutTargetId, AboutLinkSpec> = new Map(
  ABOUT_LINKS.map((link) => [link.id, link]),
);

/** Looks up one About link destination by its closed target identifier. */
export function aboutLinkById(id: AboutTargetId): AboutLinkSpec {
  const link = ABOUT_LINK_BY_ID.get(id);
  if (link !== undefined) return link;
  return ABOUT_LINKS[0] as AboutLinkSpec;
}

/** Returns the matching About link when `memberId` is one of the four link targets, else null. */
export function findAboutLinkByMemberId(memberId: string | null): AboutLinkSpec | null {
  if (memberId === null) return null;
  for (const link of ABOUT_LINKS) {
    if (link.id === memberId) return link;
  }
  return null;
}

/**
 * Guards opening About so it never stacks above a blocking decision surface
 * (such as an active board configuration edit or a future blocking modal).
 */
export function canOpenAbout(state: {
  readonly editingBoardConfig: boolean;
  readonly hasBlockingModal?: boolean;
}): boolean {
  return !state.editingBoardConfig && state.hasBlockingModal !== true;
}
