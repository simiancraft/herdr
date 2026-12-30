import { describe, expect, test } from 'bun:test';
import {
  ABOUT_BYLINE_BRAND,
  ABOUT_BYLINE_PREFIX,
  ABOUT_CLOSE_ID,
  ABOUT_CLOSE_LABEL,
  ABOUT_DIALOG_ID,
  ABOUT_LINKS,
  ABOUT_TITLE,
  ABOUT_TRIGGER_ID,
  aboutLinkById,
  canOpenAbout,
  findAboutLinkByMemberId,
} from '../../../../src/mods/simian-space/model/about.ts';
import { ICONS } from '../../../../src/mods/simian-space/model/assets.ts';

describe('model/about closed destination table and guards', () => {
  test('declares the four exact About destinations in reading order with shipped icons', () => {
    expect(ABOUT_TITLE).toBe('About Simian Space');
    expect(ABOUT_CLOSE_LABEL).toBe('Close About');
    expect(ABOUT_TRIGGER_ID).toBe('footer-about');
    expect(ABOUT_DIALOG_ID).toBe('about-dialog');
    expect(ABOUT_CLOSE_ID).toBe('about-close');
    expect(`${ABOUT_BYLINE_PREFIX}${ABOUT_BYLINE_BRAND}`).toBe('Crafted with care by Simiancraft');

    expect(ABOUT_LINKS).toEqual([
      {
        id: 'about-home',
        kind: 'signature',
        label: 'Crafted with care by Simiancraft',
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
    ]);

    for (const link of ABOUT_LINKS) {
      expect(aboutLinkById(link.id)).toEqual(link);
      expect(findAboutLinkByMemberId(link.id)).toEqual(link);
    }
    expect(findAboutLinkByMemberId(ABOUT_CLOSE_ID)).toBeNull();
    expect(findAboutLinkByMemberId(null)).toBeNull();
    expect(findAboutLinkByMemberId('constructor')).toBeNull();
    expect(findAboutLinkByMemberId('__proto__')).toBeNull();
  });

  test('canOpenAbout refuses stacking above a blocking decision surface', () => {
    expect(canOpenAbout({ editingBoardConfig: false })).toBe(true);
    expect(canOpenAbout({ editingBoardConfig: true })).toBe(false);
    expect(canOpenAbout({ editingBoardConfig: false, hasBlockingModal: true })).toBe(false);
    expect(canOpenAbout({ editingBoardConfig: true, hasBlockingModal: true })).toBe(false);
  });
});
