import { h_flex, v_flex } from 'gpui-base';
import { type Color, type Context, div, image, type NativeElement } from 'gpui-kit';
import { onPressClick } from '../../../lib/simian-herdr-ui/adapter/click-gesture.ts';
import type { KitRenderContext } from '../../../lib/simian-herdr-ui/adapter/render-part.ts';
import { renderColorPicker } from '../../../lib/simian-herdr-ui/components/color-picker/color-picker.ts';
import {
  FACTORY_LOOK_SWATCHES,
  FACTORY_SKY_PRESETS,
  factorySkyPreviewFocus,
  fitFactoryNameFontSize,
  type ResolvedFactoryLook,
} from '../model/factory/looks.ts';
import { formatFactoryRefreshAge } from '../model/format/time.ts';
import type { SimianSpaceSnapshot } from '../model/types.ts';
import { alert } from '../ui/alert.ts';
import { button } from '../ui/button.ts';
import { card as surface } from '../ui/card.ts';
import { separator } from '../ui/separator.ts';
import { RULE, SPACE, TEXT_SIZE, type UiTokens } from '../ui/tokens.ts';
import type { FactoryLooksController } from './factory-looks.ts';

export interface FactoryLooksRegistrationAdapter {
  readonly openEditorId: string | null;
  readonly lookFor: (factoryId: string) => ResolvedFactoryLook | undefined;
  readonly styleName: (nameNode: NativeElement, factoryId: string) => NativeElement;
  readonly decorateCard: (t: UiTokens, card: NativeElement, factoryId: string) => void;
  readonly toggleEditor: (factoryId: string, cx: Context) => void;
  readonly renderEditor: (t: UiTokens, factoryId: string, width: number) => NativeElement | null;
  readonly appendDemoCards: (
    t: UiTokens,
    items: NativeElement[],
    snapshot: SimianSpaceSnapshot,
    skies: ReadonlyMap<string, string> | undefined,
    now: number,
    width: number,
  ) => void;
}

const COLOR_PICKER_PRESETS = FACTORY_LOOK_SWATCHES.map((swatch) => ({
  value: swatch.hex,
  label: `${swatch.label} ${swatch.mark}`,
}));

const SETTINGS_CARD_NAME_SIZES = [
  TEXT_SIZE.titleSm,
  TEXT_SIZE.titleXs,
  TEXT_SIZE.subhead,
  TEXT_SIZE.lead,
  TEXT_SIZE.body,
] as const;

/** Creates the zero-collision Settings > Factories card decorator and inline Looks editor adapter. */
export function createFactoryLooksRegistrationAdapter(options: {
  readonly mode: 'demo' | 'live';
  readonly controller: FactoryLooksController;
  readonly looks: ReadonlyMap<string, ResolvedFactoryLook>;
  readonly skySlotPaths: ReadonlyMap<number, string> | undefined;
  readonly kitContext: KitRenderContext;
}): FactoryLooksRegistrationAdapter {
  const { mode, controller, looks, skySlotPaths, kitContext } = options;

  const renderEditor = (t: UiTokens, factoryId: string, width: number): NativeElement | null => {
    if (controller.openEditorId !== factoryId) return null;
    const look = looks.get(factoryId);
    if (!look) return null;
    return renderFactoryLooksEditor({
      t,
      mode,
      factoryId,
      look,
      width,
      controller,
      skySlotPaths,
      kitContext,
    });
  };

  const styleName = (nameNode: NativeElement, factoryId: string): NativeElement => {
    const look = looks.get(factoryId);
    if (!look) return nameNode;
    return nameNode
      .border_b(RULE.accent)
      .border_color(look.hex as Color)
      .pb(SPACE.s1);
  };

  const decorateCard = (t: UiTokens, card: NativeElement, factoryId: string): void => {
    const look = looks.get(factoryId);
    if (!look) return;
    card.border_l(RULE.accent).border_color(look.hex as Color);
    if (look.brokenPictureNotice !== null) {
      card.child(
        div()
          .id(`registration-broken-look-${factoryId}`)
          .text_size(TEXT_SIZE.compact)
          .text_color(t.textMuted)
          .whitespace_normal()
          .child(look.brokenPictureNotice),
      );
    }
  };

  return {
    openEditorId: controller.openEditorId,
    lookFor: (id) => looks.get(id),
    styleName,
    decorateCard,
    toggleEditor: (id, cx) => controller.toggleEditor(id, cx),
    renderEditor,
    appendDemoCards: (t, items, snapshot, skies, now, width) => {
      if (snapshot.factories.length === 0) return;
      const columns = width >= 2 * 360 + 3 * SPACE.s12 ? 2 : 1;
      let group = h_flex();
      for (const [index, factory] of snapshot.factories.entries()) {
        if (index % columns === 0) {
          group = h_flex().w_full().flex_none().items_start().gap(SPACE.s12);
          items.push(group);
        }
        const id = factory.id;
        const look = looks.get(id);
        const card = surface(t, {
          id: `registration-board-${id}`,
          surface: 'dense',
          padding: 'md',
          gap: 'sm',
          minWidth: SPACE.s0,
        }).flex_1();
        const previewPath = look?.picture.kind === 'file' ? look.picture.path : skies?.get(id);
        const thumb = renderSettingsPictureThumb(t, previewPath);
        const age = formatFactoryRefreshAge(factory.refreshedAtMs, now);
        const status = factory.staleError ? 'Could not read' : age ? `Read ${age}` : 'Not read yet';
        const colWidth = Math.floor((width - (columns + 1) * SPACE.s12) / columns);
        const nameSize = fitFactoryNameFontSize(
          factory.name,
          colWidth - 88 - 2 * SPACE.s16,
          SETTINGS_CARD_NAME_SIZES,
        );
        const nameNode = styleName(
          div().text_size(nameSize).text_color(t.text).truncate().child(factory.name),
          id,
        );
        card.child(
          h_flex()
            .w_full()
            .items_center()
            .gap(SPACE.s8)
            .child(thumb)
            .child(
              v_flex()
                .min_w(SPACE.s0)
                .flex_1()
                .items_start()
                .gap(SPACE.s4)
                .child(nameNode)
                .child(
                  div()
                    .text_size(TEXT_SIZE.body)
                    .text_color(t.textMuted)
                    .truncate()
                    .child(`${factory.repository} · ${status}`),
                ),
            ),
        );
        decorateCard(t, card, id);
        const editorOpen = controller.openEditorId === id;
        card.child(
          h_flex()
            .w_full()
            .items_center()
            .justify_end()
            .gap(SPACE.s8)
            .child(
              button(t, {
                variant: 'compact',
                id: `registration-looks-${id}`,
                label: editorOpen ? 'Close looks ▴' : 'Looks ▾',
                size: 'md',
                tone: 'default',
                onClick: (cx) => controller.toggleEditor(id, cx),
              }),
            ),
        );
        const editor = renderEditor(t, id, width);
        if (editor) card.child(editor);
        group.child(card);
      }
      if (snapshot.factories.length % columns !== 0) {
        group.child(div().flex_1().p(SPACE.s12).border(RULE.hairline).border_color(t.transparent));
      }
    },
  };
}

/** Renders the 88 x 52 picture thumbnail on a Settings > Factories card without overlaying stars on user pictures. */
export function renderSettingsPictureThumb(t: UiTokens, path: string | undefined): NativeElement {
  const box = div()
    .relative()
    .w(88)
    .h(52)
    .flex_none()
    .overflow_hidden()
    .border(RULE.hairline)
    .border_color(t.hairline)
    .bg(t.cardBg);
  if (!path) return box;
  appendCroppedPreviewLayers(box, path, 88, 52, 26);
  return box;
}

/** True when `assetPath` points to a user-imported picture (`own-*`) in `data/simian-space/looks/`. */
export function isOwnFactoryPictureAsset(assetPath: string | null | undefined): boolean {
  return typeof assetPath === 'string' && assetPath.startsWith('data/simian-space/looks/own-');
}

function renderFactoryLooksEditor(params: {
  readonly t: UiTokens;
  readonly mode: 'demo' | 'live';
  readonly factoryId: string;
  readonly look: ResolvedFactoryLook;
  readonly width: number;
  readonly controller: FactoryLooksController;
  readonly skySlotPaths: ReadonlyMap<number, string> | undefined;
  readonly kitContext: KitRenderContext;
}): NativeElement {
  const { t, mode, factoryId, look, controller, skySlotPaths, kitContext } = params;
  const demoMode = mode === 'demo';
  const busy = controller.busyFactoryId === factoryId;
  const notice = controller.noticeFor(factoryId);
  const canReset = look.hasCustomColor || look.hasCustomPicture;

  const headerRow = h_flex()
    .w_full()
    .flex_wrap()
    .items_center()
    .justify_between()
    .gap(SPACE.s8)
    .child(
      div()
        .text_size(TEXT_SIZE.bodyLg)
        .font_semibold()
        .text_color(t.text)
        .child(`Looks · ${look.swatch.label} ${look.mark}`),
    )
    .child(
      h_flex()
        .items_center()
        .gap(SPACE.s6)
        .child(
          button(t, {
            variant: 'compact',
            id: `registration-default-look-${factoryId}`,
            label: 'Default',
            size: 'sm',
            tone: 'quiet',
            disabled: busy || !canReset,
            tooltip: 'Restore the assigned default color and sky',
            onClick: (cx) => controller.resetToDefault(mode, factoryId, cx),
          }),
        )
        .child(
          button(t, {
            variant: 'compact',
            id: `registration-close-looks-${factoryId}`,
            label: 'Done',
            size: 'sm',
            tone: 'default',
            onClick: (cx) => controller.toggleEditor(factoryId, cx),
          }),
        ),
    );

  const colorSection = v_flex()
    .w_full()
    .gap(SPACE.s6)
    .child(
      div()
        .text_size(TEXT_SIZE.compact)
        .text_color(t.textMuted)
        .child('Color (edges, underline, and chart series; selection stays cyan)'),
    )
    .child(
      renderColorPicker(kitContext, {
        id: `registration-color-${factoryId}`,
        ariaLabel: 'Factory color',
        presetsLabel: 'Factory color swatches',
        value: look.hex,
        presets: COLOR_PICKER_PRESETS,
        showChannels: false,
        showHexInput: false,
        showHostNote: false,
        valueLabel: `${look.swatch.label} ${look.mark}${look.hasCustomColor ? '' : ' · Default'}`,
        density: 'compact',
        disabled: busy,
        onValueChange: (nextHex) => controller.selectColorByHex(mode, factoryId, nextHex),
      }),
    );

  const pictureHeading = h_flex()
    .w_full()
    .flex_wrap()
    .items_center()
    .justify_between()
    .gap(SPACE.s8)
    .child(
      div()
        .text_size(TEXT_SIZE.compact)
        .text_color(t.textMuted)
        .child(
          look.picture.kind === 'file'
            ? 'Picture · Own picture (PNG, JPEG, WebP, or SVG up to 8 MB and 4096 px)'
            : `Picture · Sky ${look.picture.slot + 1}${look.hasCustomPicture ? '' : ' (Default)'}`,
        ),
    )
    .child(
      button(t, {
        variant: 'compact',
        id: `registration-own-picture-${factoryId}`,
        label: busy ? 'Reading picture…' : 'Own picture…',
        size: 'sm',
        tone: 'default',
        disabled: demoMode || busy,
        tooltip: demoMode
          ? 'Switch to Live to use your own picture'
          : 'Choose a PNG, JPEG, WebP, or SVG picture up to 8 MB and 4096 px',
        onClick: (cx) => controller.pickOwnPicture(mode, factoryId, cx),
      }),
    );

  const skyThumbs = h_flex().w_full().flex_wrap().gap(SPACE.s6);
  for (const preset of FACTORY_SKY_PRESETS) {
    const active = look.picture.kind === 'sky' && look.picture.slot === preset.slot;
    const isAssigned = look.assignedSky === preset.slot;
    const thumbId = `registration-sky-${factoryId}-${preset.slot}`;
    const gasPath = skySlotPaths?.get(preset.slot);
    const cell = v_flex()
      .relative()
      .w(76)
      .h(46)
      .flex_none()
      .overflow_hidden()
      .justify_end()
      .bg(t.canvasBg)
      .border(active ? RULE.strong : RULE.hairline)
      .border_color(active ? t.cyan : isAssigned ? (look.hex as Color) : t.hairline)
      .cursor_pointer()
      .hover((s) => s.border_color(t.cyan));
    if (gasPath) {
      appendCroppedPreviewLayers(cell, gasPath, 76, 46, 17);
    }
    cell.child(
      h_flex()
        .w_full()
        .px(SPACE.s4)
        .py(SPACE.s1)
        .justify_between()
        .items_center()
        .bg(t.panelDenseBg)
        .child(
          div()
            .text_size(TEXT_SIZE.mini)
            .text_color(active ? t.cyan : t.text)
            .child(String(preset.slot + 1)),
        )
        .when(isAssigned, (row) =>
          row.child(div().text_size(TEXT_SIZE.mini).text_color(t.textMuted).child('Default')),
        ),
    );
    skyThumbs.child(
      onPressClick(
        cell
          .id(thumbId)
          .role('button')
          .tooltip(`${preset.label} · ${preset.detail}${isAssigned ? ' · Default' : ''}`),
        thumbId,
        (_, cx) => {
          if (!busy) controller.selectSkySlot(mode, factoryId, preset.slot, cx);
        },
      ),
    );
  }

  const panel = v_flex()
    .id(`registration-looks-panel-${factoryId}`)
    .w_full()
    .p(SPACE.s10)
    .gap(SPACE.s8)
    .bg(t.panelDenseBg)
    .border(RULE.hairline)
    .border_color(look.hex as Color)
    .child(headerRow)
    .child(separator(t))
    .child(colorSection)
    .child(separator(t))
    .child(pictureHeading);

  if (look.picture.kind === 'file') {
    panel.child(
      h_flex()
        .id(`registration-own-preview-${factoryId}`)
        .w_full()
        .items_center()
        .gap(SPACE.s8)
        .p(SPACE.s6)
        .bg(t.panelDenseBg)
        .border(RULE.hairline)
        .border_color(t.cyan)
        .child(image(look.picture.path).w(72).h(44).flex_none())
        .child(
          v_flex()
            .flex_1()
            .min_w(SPACE.s0)
            .gap(SPACE.s2)
            .child(div().text_size(TEXT_SIZE.body).text_color(t.text).child('Active own picture'))
            .child(
              div()
                .text_size(TEXT_SIZE.caption)
                .text_color(t.textMuted)
                .truncate()
                .child(look.picture.file),
            ),
        ),
    );
  }

  panel.child(skyThumbs);

  if (notice !== null) {
    panel.child(
      alert(t, {
        id: `registration-looks-notice-${factoryId}`,
        variant: 'strip',
        tone: 'amber',
        titleZone: div()
          .flex_1()
          .min_w(SPACE.s0)
          .whitespace_normal()
          .text_size(TEXT_SIZE.body)
          .text_color(t.text)
          .child(notice),
      }),
    );
  }

  return panel;
}

function appendCroppedPreviewLayers(
  box: NativeElement,
  assetPath: string,
  boxW: number,
  boxH: number,
  visibleCenterY: number,
): void {
  const { focusX, focusY, zoom } = factorySkyPreviewFocus(assetPath);
  const imgW = Math.max(boxW, Math.round(boxW * zoom));
  const imgH = Math.max(boxH, Math.round((imgW * 9) / 16));
  const left = Math.max(boxW - imgW, Math.min(0, Math.round(boxW / 2 - imgW * focusX)));
  const top = Math.max(boxH - imgH, Math.min(0, Math.round(visibleCenterY - imgH * focusY)));
  box.child(image(assetPath).absolute().left(left).top(top).w(imgW).h(imgH));
  if (!isOwnFactoryPictureAsset(assetPath)) {
    const stars = assetPath.endsWith('sky-cygnus-base.svg')
      ? 'mods/simian-space/sky-cygnus-stars.svg'
      : 'mods/simian-space/sky-cinder-stars.svg';
    box.child(image(stars).absolute().left(left).top(top).w(imgW).h(imgH));
  }
}
