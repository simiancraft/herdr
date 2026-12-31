import { describe, expect, test } from 'bun:test';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { AVATAR_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/avatar/scene.ts'
);
const { avatarPrimitive, createAvatarController, renderAvatar } = await import(
  '../../../../src/lib/simian-herdr-ui/components/avatar/avatar.ts'
);
const { resolvePartStyle } = await import('../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { NEUTRAL_SKIN } = await import('../../../../src/lib/simian-herdr-ui/skins/neutral.ts');
const { resolveKitTokens } = await import('../../../../src/lib/simian-herdr-ui/skins/tokens.ts');
const {
  attrOfNode,
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodesBySlot,
  gpuiRoleOfNode,
  readLastCallArg,
  roleOfNode,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

describe('components/avatar', () => {
  test('enforces mutual exclusion between image and fallback slots', () => {
    const withImage = mountKit((ctx) =>
      renderAvatar(ctx, {
        id: 'av-loaded',
        name: 'Ada Lovelace',
        src: 'avatars/ada.png',
      }),
    );
    try {
      const root = withImage.root();
      expect(avatarPrimitive.definitionName).toBe('avatar');
      expect(attrOfNode(root, 'data-state')).toBe('loaded');
      expect(findNodesBySlot(root, 'avatar-image').length).toBe(1);
      expect(findNodesBySlot(root, 'avatar-fallback').length).toBe(0);
      const imageNodes = findAllNodes(root).filter((n) => n.kind === 'image');
      expect(imageNodes.length).toBe(1);
    } finally {
      withImage.dispose();
    }

    for (const emptySrc of [undefined, null, '', '   '] as const) {
      const withoutImage = mountKit((ctx) =>
        renderAvatar(ctx, {
          id: 'av-empty',
          name: 'Ada Lovelace',
          src: emptySrc,
        }),
      );
      try {
        const root = withoutImage.root();
        expect(attrOfNode(root, 'data-state')).toBe('fallback');
        expect(findNodesBySlot(root, 'avatar-image').length).toBe(0);
        expect(findNodesBySlot(root, 'avatar-fallback').length).toBe(1);
        expect(findAllNodes(root).filter((n) => n.kind === 'image').length).toBe(0);
      } finally {
        withoutImage.dispose();
      }
    }
  });

  test('derives deterministic uppercase initial from name, supports fallbackText/fallbackIcon, and uses ? for unknown or unavailable', () => {
    const cases: Array<{
      name?: string;
      fallbackText?: string;
      unavailable?: boolean;
      want: string;
    }> = [
      { name: 'Ada Lovelace', want: 'A' },
      { name: '  grace hopper ', want: 'G' },
      { name: '@operator', want: 'O' },
      { name: 'Ada Lovelace', fallbackText: 'AL', want: 'AL' },
      { name: '   ', want: '?' },
      { want: '?' },
      { unavailable: true, want: '?' },
    ];

    for (let i = 0; i < cases.length; i += 1) {
      const tc = cases[i];
      if (tc === undefined) continue;
      const view = mountKit((ctx) =>
        renderAvatar(ctx, {
          id: `av-init-${i}`,
          name: tc.name,
          fallbackText: tc.fallbackText,
          unavailable: tc.unavailable,
        }),
      );
      try {
        const fallback = findNodesBySlot(view.root(), 'avatar-fallback')[0];
        expect(fallback).toBeDefined();
        expect(fallback !== undefined ? collectNodeText(fallback).join('') : '').toBe(tc.want);
        if (tc.unavailable === true) {
          expect(attrOfNode(view.root(), 'data-state')).toBe('unavailable');
          expect(attrOfNode(view.root(), 'data-unavailable')).toBe('');
        }
      } finally {
        view.dispose();
      }
    }

    const iconView = mountKit((ctx) =>
      renderAvatar(ctx, {
        id: 'av-icon-fb',
        name: 'Bot',
        fallbackIcon: 'icons/bot.svg',
      }),
    );
    try {
      const fallback = findNodesBySlot(iconView.root(), 'avatar-fallback')[0];
      expect(fallback).toBeDefined();
      const svgs =
        fallback !== undefined ? findAllNodes(fallback).filter((n) => n.kind === 'svg') : [];
      expect(svgs.length).toBe(1);
    } finally {
      iconView.dispose();
    }
  });

  test('switches cleanly from image to fallback on imageFailed and via imperative controller', () => {
    let failed = false;
    const view = mountKit((ctx) =>
      renderAvatar(ctx, {
        id: 'av-fail-prop',
        name: 'Grace Hopper',
        src: 'avatars/grace.png',
        imageFailed: failed,
      }),
    );
    try {
      expect(findNodesBySlot(view.root(), 'avatar-image').length).toBe(1);
      expect(findNodesBySlot(view.root(), 'avatar-fallback').length).toBe(0);

      failed = true;
      view.rerender();
      expect(findNodesBySlot(view.root(), 'avatar-image').length).toBe(0);
      expect(findNodesBySlot(view.root(), 'avatar-fallback').length).toBe(1);
      expect(attrOfNode(view.root(), 'data-image-failed')).toBe('');
      const fallback = findNodesBySlot(view.root(), 'avatar-fallback')[0];
      expect(fallback !== undefined ? collectNodeText(fallback).join('') : '').toBe('G');
    } finally {
      view.dispose();
    }

    const controller = createAvatarController();
    const ctrlView = mountKit((ctx) =>
      renderAvatar(ctx, {
        id: 'av-ctrl',
        name: 'Katherine Johnson',
        src: 'avatars/katherine.png',
        controller,
      }),
    );
    try {
      expect(controller.call((api) => api.hasImage())).toBe(true);
      expect(controller.call((api) => api.isImageFailed())).toBe(false);
      expect(controller.call((api) => api.getFallbackText())).toBe('K');

      controller.call((api) => api.markImageFailed());
      ctrlView.rerender();
      expect(controller.call((api) => api.hasImage())).toBe(false);
      expect(controller.call((api) => api.isImageFailed())).toBe(true);
      expect(findNodesBySlot(ctrlView.root(), 'avatar-image').length).toBe(0);
      expect(findNodesBySlot(ctrlView.root(), 'avatar-fallback').length).toBe(1);

      controller.call((api) => api.resetImage());
      ctrlView.rerender();
      expect(controller.call((api) => api.hasImage())).toBe(true);
      expect(findNodesBySlot(ctrlView.root(), 'avatar-image').length).toBe(1);
    } finally {
      ctrlView.dispose();
    }
  });

  test('renders status mark only when statusTone or statusMark is provided and applies tone colors and well keyline', () => {
    const tokens = resolveKitTokens();

    const plain = mountKit((ctx) =>
      renderAvatar(ctx, {
        id: 'av-no-mark',
        name: 'Plain',
      }),
    );
    expect(findNodesBySlot(plain.root(), 'avatar-mark').length).toBe(0);
    plain.dispose();

    const tonePairs = [
      ['neutral', tokens.colors.unknown],
      ['accent', tokens.colors.accent],
      ['info', tokens.colors.info],
      ['success', tokens.colors.success],
      ['warning', tokens.colors.warning],
      ['danger', tokens.colors.danger],
    ] as const;

    for (const [tone, expectedBg] of tonePairs) {
      const view = mountKit(
        (ctx) =>
          renderAvatar(ctx, {
            id: `av-mark-${tone}`,
            name: 'Subject',
            statusTone: tone,
          }),
        { tokens },
      );
      try {
        const mark = findNodesBySlot(view.root(), 'avatar-mark')[0];
        expect(mark).toBeDefined();
        if (mark === undefined) continue;
        expect(roleOfNode(mark)).toBe('presentation');
        expect(attrOfNode(mark, 'data-tone')).toBe(tone);
        expect(readLastCallArg(mark, 'bg')).toBe(expectedBg);
        expect(readLastCallArg(mark, 'border')).toBe(tokens.stroke.hairline);
        expect(readLastCallArg(mark, 'border_color')).toBe(tokens.colors.well);
      } finally {
        view.dispose();
      }
    }

    const glyphMark = mountKit((ctx) =>
      renderAvatar(ctx, {
        id: 'av-mark-glyph',
        name: 'Alert',
        statusMark: '!',
      }),
    );
    try {
      const mark = findNodesBySlot(glyphMark.root(), 'avatar-mark')[0];
      expect(mark).toBeDefined();
      expect(mark !== undefined ? collectNodeText(mark).join('') : '').toBe('!');
    } finally {
      glyphMark.dispose();
    }
  });

  test('applies ARIA img role and aria-label only when named, and keeps identical bounds across states, densities, and shapes', () => {
    const tokens = resolveKitTokens();

    const namedByName = mountKit((ctx) =>
      renderAvatar(ctx, {
        id: 'av-aria-name',
        name: 'Ada Lovelace',
        tooltip: 'Ada Lovelace',
      }),
    );
    expect(roleOfNode(namedByName.root())).toBe('img');
    expect(gpuiRoleOfNode(namedByName.root())).toBe('image');
    expect(attrOfNode(namedByName.root(), 'aria-label')).toBe('Ada Lovelace');
    expect(namedByName.root().tooltipText).toBe('Ada Lovelace');
    namedByName.dispose();

    const namedByAria = mountKit((ctx) =>
      renderAvatar(ctx, {
        id: 'av-aria-explicit',
        name: 'Ada Lovelace',
        ariaLabel: 'Chief Analyst',
      }),
    );
    expect(roleOfNode(namedByAria.root())).toBe('img');
    expect(attrOfNode(namedByAria.root(), 'aria-label')).toBe('Chief Analyst');
    namedByAria.dispose();

    const decorative = mountKit((ctx) =>
      renderAvatar(ctx, {
        id: 'av-decorative',
      }),
    );
    expect(roleOfNode(decorative.root())).toBeUndefined();
    expect(gpuiRoleOfNode(decorative.root())).toBeUndefined();
    expect(attrOfNode(decorative.root(), 'aria-label')).toBeUndefined();
    expect(attrOfNode(decorative.root(), 'aria-hidden')).toBe('true');
    decorative.dispose();

    const loaded = mountKit(
      (ctx) =>
        renderAvatar(ctx, {
          id: 'av-b-loaded',
          name: 'Ada',
          src: 'avatars/ada.png',
          density: 'regular',
        }),
      { tokens },
    );
    const broken = mountKit(
      (ctx) =>
        renderAvatar(ctx, {
          id: 'av-b-broken',
          name: 'Grace',
          src: 'avatars/broken.png',
          imageFailed: true,
          density: 'regular',
        }),
      { tokens },
    );
    const unavailable = mountKit(
      (ctx) =>
        renderAvatar(ctx, {
          id: 'av-b-unavail',
          unavailable: true,
          density: 'regular',
        }),
      { tokens },
    );
    try {
      for (const driver of [loaded, broken, unavailable]) {
        expect(readLastCallArg(driver.root(), 'w')).toBe(tokens.density.regular.discSize);
        expect(readLastCallArg(driver.root(), 'h')).toBe(tokens.density.regular.discSize);
        expect(readLastCallArg(driver.root(), 'rounded')).toBe(tokens.radius.none);
      }
      expect(readLastCallArg(unavailable.root(), 'border_color')).toBe(tokens.colors.unknown);
    } finally {
      loaded.dispose();
      broken.dispose();
      unavailable.dispose();
    }

    const compactRoot = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'avatar',
      part: 'root',
      density: 'compact',
      variant: 'square',
    });
    const compactMark = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'avatar',
      part: 'mark',
      density: 'compact',
      tone: 'success',
    });
    const circleRoot = resolvePartStyle(NEUTRAL_SKIN, tokens, {
      component: 'avatar',
      part: 'root',
      variant: 'circle',
    });
    expect(compactRoot.width).toBe(20);
    expect(compactRoot.height).toBe(20);
    expect(compactMark.width).toBe(10);
    expect(compactMark.height).toBe(10);
    expect(circleRoot.radius).toBe(tokens.radius.pill);
  });

  test('renders every scene in AVATAR_CATALOGUE_ENTRY cleanly with zero duplicate IDs', () => {
    expect(AVATAR_CATALOGUE_ENTRY.id).toBe('avatar');
    expect(AVATAR_CATALOGUE_ENTRY.category).toBe('basics');
    for (const scene of AVATAR_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      expect(view.root().childNodes.length).toBeGreaterThan(0);
      expect(findDuplicateIds(view.root())).toEqual([]);
      view.dispose();
    }
  });
});
