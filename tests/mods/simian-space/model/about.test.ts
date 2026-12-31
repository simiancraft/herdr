import { describe, expect, test } from 'bun:test';
import {
  ABOUT_BYLINE_BRAND,
  ABOUT_BYLINE_PREFIX,
  ABOUT_LINKS,
  ABOUT_TITLE,
  ABOUT_TRIGGER_ID,
  aboutLinkById,
  findAboutLinkByMemberId,
} from '../../../../src/mods/simian-space/model/about.ts';
import { ICONS } from '../../../../src/mods/simian-space/model/assets.ts';

describe('model/about closed destination table', () => {
  test('declares the four exact About destinations in reading order with shipped icons', () => {
    expect(ABOUT_TITLE).toBe('About Simian Space');
    expect(ABOUT_TRIGGER_ID).toBe('footer-about');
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
    expect(findAboutLinkByMemberId(null)).toBeNull();
    expect(findAboutLinkByMemberId('constructor')).toBeNull();
    expect(findAboutLinkByMemberId('__proto__')).toBeNull();
  });
});
