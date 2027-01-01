/**
 * Neutral default skin for `simian-herdr-ui`.
 *
 * Plain, legible, high-contrast baseline rendered when no custom designer skin
 * is supplied. Uses `KitTokens` exclusively with zero bare style literals.
 */

import {
  type ComponentSkinParts,
  defineSkin,
  type KitSkin,
  type SkinFocusRingSpec,
} from './contract.ts';
import { buildNeutralAlertSkin } from './neutral-alert.ts';
import { buildNeutralAlertDialogSkin } from './neutral-alert-dialog.ts';
import { buildNeutralAreaChartSkin } from './neutral-area-chart.ts';
import { buildNeutralAutocompleteSkin } from './neutral-autocomplete.ts';
import { buildNeutralAvatarSkin } from './neutral-avatar.ts';
import { buildNeutralBadgeSkin } from './neutral-badge.ts';
import { buildNeutralBarChartSkin } from './neutral-bar-chart.ts';
import { buildNeutralBreadcrumbSkin } from './neutral-breadcrumb.ts';
import { buildNeutralCalendarSkin } from './neutral-calendar.ts';
import { buildNeutralCardSkin } from './neutral-card.ts';
import { buildNeutralCarouselSkin } from './neutral-carousel.ts';
import { buildNeutralChartTooltipSkin } from './neutral-chart-tooltip.ts';
import { buildNeutralCheckboxSkin } from './neutral-checkbox.ts';
import { buildNeutralCollapsibleSkin } from './neutral-collapsible.ts';
import { buildNeutralColorPickerSkin } from './neutral-color-picker.ts';
import { buildNeutralComboboxSkin } from './neutral-combobox.ts';
import { buildNeutralCommandSkin } from './neutral-command.ts';
import { buildNeutralDateInputSkin } from './neutral-date-input.ts';
import { buildNeutralDatePickerSkin } from './neutral-date-picker.ts';
import { buildNeutralDialogSkin } from './neutral-dialog.ts';
import { buildNeutralDrawerSkin } from './neutral-drawer.ts';
import { buildNeutralEmptyStateSkin } from './neutral-empty-state.ts';
import { buildNeutralFieldSkin } from './neutral-field.ts';
import { buildNeutralFileInputSkin } from './neutral-file-input.ts';
import { buildNeutralFlowGraphSkin } from './neutral-flow-graph.ts';
import { buildNeutralGalacticBackdropSkin } from './neutral-galactic-backdrop.ts';
import { buildNeutralHoverCardSkin } from './neutral-hover-card.ts';
import { buildNeutralImageCropperSkin } from './neutral-image-cropper.ts';
import { buildNeutralInputSkin } from './neutral-input.ts';
import { buildNeutralKeyboardHintSkin } from './neutral-keyboard-hint.ts';
import { buildNeutralLabelSkin } from './neutral-label.ts';
import { buildNeutralLabelValueSkin } from './neutral-label-value.ts';
import { buildNeutralLaneChartSkin } from './neutral-lane-chart.ts';
import { buildNeutralLineChartSkin } from './neutral-line-chart.ts';
import { buildNeutralListItemSkin } from './neutral-list-item.ts';
import { buildNeutralListboxSkin } from './neutral-listbox.ts';
import { buildNeutralMenuSkin } from './neutral-menu.ts';
import { buildNeutralMenubarSkin } from './neutral-menubar.ts';
import { buildNeutralMeterSkin } from './neutral-meter.ts';
import { buildNeutralMomentRowsSkin } from './neutral-moment-rows.ts';
import { buildNeutralNavigationMenuSkin } from './neutral-navigation-menu.ts';
import { buildNeutralNumberInputSkin } from './neutral-number-input.ts';
import { buildNeutralPaginationSkin } from './neutral-pagination.ts';
import { buildNeutralPanelSkin } from './neutral-panel.ts';
import { buildNeutralPasswordInputSkin } from './neutral-password-input.ts';
import { buildNeutralPieChartSkin } from './neutral-pie-chart.ts';
import { buildNeutralPopoverSkin } from './neutral-popover.ts';
import { buildNeutralPreferencesSkin } from './neutral-preferences.ts';
import { buildNeutralProgressSkin } from './neutral-progress.ts';
import { buildNeutralRadarChartSkin } from './neutral-radar-chart.ts';
import { buildNeutralRadialChartSkin } from './neutral-radial-chart.ts';
import { buildNeutralRadioSkin } from './neutral-radio.ts';
import { buildNeutralRangeStripSkin } from './neutral-range-strip.ts';
import { buildNeutralRatingSkin } from './neutral-rating.ts';
import { buildNeutralResizableSkin } from './neutral-resizable.ts';
import { buildNeutralScrollAreaSkin } from './neutral-scroll-area.ts';
import { buildNeutralSearchSkin } from './neutral-search.ts';
import { buildNeutralSegmentedControlSkin } from './neutral-segmented-control.ts';
import { buildNeutralSelectSkin } from './neutral-select.ts';
import { buildNeutralSeparatorSkin } from './neutral-separator.ts';
import { buildNeutralSkeletonSkin } from './neutral-skeleton.ts';
import { buildNeutralSliderSkin } from './neutral-slider.ts';
import { buildNeutralSparklineSkin } from './neutral-sparkline.ts';
import { buildNeutralSpinnerSkin } from './neutral-spinner.ts';
import { buildNeutralStatSkin } from './neutral-stat.ts';
import { buildNeutralStepperSkin } from './neutral-stepper.ts';
import { buildNeutralTableSkin } from './neutral-table.ts';
import { buildNeutralTabsSkin } from './neutral-tabs.ts';
import { buildNeutralTagSkin } from './neutral-tag.ts';
import { buildNeutralTextareaSkin } from './neutral-textarea.ts';
import { buildNeutralTickStripSkin } from './neutral-tick-strip.ts';
import { buildNeutralTimeInputSkin } from './neutral-time-input.ts';
import { buildNeutralTimelineSkin } from './neutral-timeline.ts';
import { buildNeutralToastSkin } from './neutral-toast.ts';
import { buildNeutralToggleSkin } from './neutral-toggle.ts';
import { buildNeutralTokenInputSkin } from './neutral-token-input.ts';
import { buildNeutralToolbarSkin } from './neutral-toolbar.ts';
import { buildNeutralTooltipSkin } from './neutral-tooltip.ts';
import { buildNeutralTreeSkin } from './neutral-tree.ts';
import { buildNeutralTrendChartSkin } from './neutral-trend-chart.ts';
import { buildNeutralTriggerMenuSkin } from './neutral-trigger-menu.ts';
import { buildNeutralViewportSkin } from './neutral-viewport.ts';
import { buildNeutralVirtualListSkin } from './neutral-virtual-list.ts';
import type { KitTokens } from './tokens.ts';

export const NEUTRAL_SKIN: KitSkin = defineSkin({
  name: 'neutral',
  components: {
    button: buildNeutralButtonSkin,
    switch: buildNeutralSwitchSkin,
    accordion: buildNeutralAccordionSkin,
    meter: buildNeutralMeterSkin,
    progress: buildNeutralProgressSkin,
    toggle: buildNeutralToggleSkin,
    checkbox: buildNeutralCheckboxSkin,
    radio: buildNeutralRadioSkin,
    'segmented-control': buildNeutralSegmentedControlSkin,
    tabs: buildNeutralTabsSkin,
    separator: buildNeutralSeparatorSkin,
    collapsible: buildNeutralCollapsibleSkin,
    slider: buildNeutralSliderSkin,
    avatar: buildNeutralAvatarSkin,
    rating: buildNeutralRatingSkin,
    pagination: buildNeutralPaginationSkin,
    toolbar: buildNeutralToolbarSkin,
    label: buildNeutralLabelSkin,
    badge: buildNeutralBadgeSkin,
    tag: buildNeutralTagSkin,
    panel: buildNeutralPanelSkin,
    'label-value': buildNeutralLabelValueSkin,
    breadcrumb: buildNeutralBreadcrumbSkin,
    alert: buildNeutralAlertSkin,
    'empty-state': buildNeutralEmptyStateSkin,
    skeleton: buildNeutralSkeletonSkin,
    spinner: buildNeutralSpinnerSkin,
    'keyboard-hint': buildNeutralKeyboardHintSkin,
    'scroll-area': buildNeutralScrollAreaSkin,
    tooltip: buildNeutralTooltipSkin,
    card: buildNeutralCardSkin,
    'list-item': buildNeutralListItemSkin,
    resizable: buildNeutralResizableSkin,
    carousel: buildNeutralCarouselSkin,
    timeline: buildNeutralTimelineSkin,
    stepper: buildNeutralStepperSkin,
    input: buildNeutralInputSkin,
    textarea: buildNeutralTextareaSkin,
    'number-input': buildNeutralNumberInputSkin,
    field: buildNeutralFieldSkin,
    search: buildNeutralSearchSkin,
    'date-input': buildNeutralDateInputSkin,
    'time-input': buildNeutralTimeInputSkin,
    'file-input': buildNeutralFileInputSkin,
    'token-input': buildNeutralTokenInputSkin,
    'password-input': buildNeutralPasswordInputSkin,
    table: buildNeutralTableSkin,
    popover: buildNeutralPopoverSkin,
    'hover-card': buildNeutralHoverCardSkin,
    dialog: buildNeutralDialogSkin,
    drawer: buildNeutralDrawerSkin,
    menu: buildNeutralMenuSkin,
    toast: buildNeutralToastSkin,
    listbox: buildNeutralListboxSkin,
    calendar: buildNeutralCalendarSkin,
    'virtual-list': buildNeutralVirtualListSkin,
    'trigger-menu': buildNeutralTriggerMenuSkin,
    menubar: buildNeutralMenubarSkin,
    'date-picker': buildNeutralDatePickerSkin,
    tree: buildNeutralTreeSkin,
    combobox: buildNeutralComboboxSkin,
    autocomplete: buildNeutralAutocompleteSkin,
    'color-picker': buildNeutralColorPickerSkin,
    'alert-dialog': buildNeutralAlertDialogSkin,
    command: buildNeutralCommandSkin,
    'navigation-menu': buildNeutralNavigationMenuSkin,
    select: buildNeutralSelectSkin,
    'galactic-backdrop': buildNeutralGalacticBackdropSkin,
    'chart-tooltip': buildNeutralChartTooltipSkin,
    sparkline: buildNeutralSparklineSkin,
    'trend-chart': buildNeutralTrendChartSkin,
    'tick-strip': buildNeutralTickStripSkin,
    'moment-rows': buildNeutralMomentRowsSkin,
    'range-strip': buildNeutralRangeStripSkin,
    stat: buildNeutralStatSkin,
    viewport: buildNeutralViewportSkin,
    'flow-graph': buildNeutralFlowGraphSkin,
    'image-cropper': buildNeutralImageCropperSkin,
    'lane-chart': buildNeutralLaneChartSkin,
    'line-chart': buildNeutralLineChartSkin,
    'area-chart': buildNeutralAreaChartSkin,
    'bar-chart': buildNeutralBarChartSkin,
    'pie-chart': buildNeutralPieChartSkin,
    'radar-chart': buildNeutralRadarChartSkin,
    'radial-chart': buildNeutralRadialChartSkin,
    preferences: buildNeutralPreferencesSkin,
  },
  fallback: buildNeutralFallbackSkin,
});

function standardFocusRing(t: KitTokens): SkinFocusRingSpec {
  return {
    frameColor: t.colors.focusRing,
    frameWidth: t.stroke.focusFrame,
    separatorColor: t.colors.focusSeparator,
    separatorWidth: t.stroke.focusSeparator,
  };
}

function buildNeutralButtonSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = standardFocusRing(t);
  return {
    root: {
      base: {
        height: t.control.mdH,
        padding: { x: t.space.s12 },
        gap: t.space.s6,
        alignItems: 'center',
        justifyContent: 'center',
        bg: t.colors.raised,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
          borderColor: t.colors.borderStrong,
        },
        active: {
          bg: t.colors.selected,
        },
      },
      variants: {
        default: {
          bg: t.colors.raised,
          borderColor: t.colors.border,
          textColor: t.colors.foreground,
        },
        solid: {
          bg: t.colors.solid,
          borderColor: t.colors.solid,
          textColor: t.colors.solidForeground,
          hover: {
            opacity: t.opacity.hover,
          },
        },
        outline: {
          bg: t.colors.transparent,
          borderColor: t.colors.borderStrong,
          textColor: t.colors.foreground,
          hover: {
            bg: t.colors.hover,
          },
        },
        subtle: {
          bg: t.colors.surface,
          borderColor: t.colors.border,
          textColor: t.colors.muted,
          hover: {
            bg: t.colors.hover,
            textColor: t.colors.foreground,
          },
        },
        ghost: {
          bg: t.colors.transparent,
          borderWidth: t.stroke.none,
          borderColor: t.colors.transparent,
          textColor: t.colors.muted,
          hover: {
            bg: t.colors.hover,
            textColor: t.colors.foreground,
          },
        },
        danger: {
          bg: t.colors.dangerSubtle,
          borderColor: t.colors.danger,
          textColor: t.colors.danger,
          hover: {
            bg: t.colors.hover,
          },
        },
      },
      tones: {
        neutral: {},
        accent: {
          borderColor: t.colors.accent,
          textColor: t.colors.accent,
        },
        info: {
          borderColor: t.colors.info,
          textColor: t.colors.info,
        },
        success: {
          borderColor: t.colors.success,
          textColor: t.colors.success,
        },
        warning: {
          borderColor: t.colors.warning,
          textColor: t.colors.warning,
        },
        danger: {
          borderColor: t.colors.danger,
          textColor: t.colors.danger,
        },
      },
      compound: {
        'solid:accent': {
          bg: t.colors.accent,
          borderColor: t.colors.accent,
          textColor: t.colors.accentForeground,
        },
        'solid:danger': {
          bg: t.colors.danger,
          borderColor: t.colors.danger,
          textColor: t.colors.accentForeground,
        },
        'solid:success': {
          bg: t.colors.success,
          borderColor: t.colors.success,
          textColor: t.colors.accentForeground,
        },
        'solid:warning': {
          bg: t.colors.warning,
          borderColor: t.colors.warning,
          textColor: t.colors.accentForeground,
        },
        'subtle:accent': {
          bg: t.colors.accentSubtle,
          borderColor: t.colors.accent,
          textColor: t.colors.accent,
        },
        'subtle:danger': {
          bg: t.colors.dangerSubtle,
          borderColor: t.colors.danger,
          textColor: t.colors.danger,
        },
      },
      densities: {
        compact: {
          height: t.density.compact.hitH,
          padding: { x: t.density.compact.insetX },
          gap: t.space.s4,
        },
        regular: {
          height: t.density.regular.hitH,
          padding: { x: t.density.regular.insetX },
          gap: t.space.s6,
        },
      },
      sizes: {
        xs: {
          height: t.control.xsH,
          padding: { x: t.space.s8 },
          gap: t.space.s4,
          textSize: t.fontSize.xs,
        },
        sm: {
          height: t.control.smH,
          padding: { x: t.space.s10 },
          gap: t.space.s5,
          textSize: t.fontSize.xs,
        },
        md: {
          height: t.control.mdH,
          padding: { x: t.space.s12 },
          gap: t.space.s6,
          textSize: t.fontSize.sm,
        },
        lg: {
          height: t.control.lgH,
          padding: { x: t.space.s16 },
          gap: t.space.s8,
          textSize: t.fontSize.md,
        },
      },
      states: {
        'icon-only': {
          width: t.density.regular.hitH,
          padding: t.space.s0,
        },
        selected: {
          bg: t.colors.selected,
          borderColor: t.colors.accent,
          edgeRules: {
            bottom: { width: t.stroke.strong, color: t.colors.accent },
          },
          textColor: t.colors.foreground,
        },
        pressed: {
          bg: t.colors.press,
        },
        busy: {
          cursor: 'default',
          hover: null,
          active: null,
        },
        focused: {
          focusRing,
        },
        disabled: {
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
          hover: null,
          active: null,
        },
      },
      whenStates: [
        {
          all: ['icon-only'],
          density: 'compact',
          style: {
            width: t.density.compact.hitH,
            padding: t.space.s0,
          },
        },
      ],
    },
    leading: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
      },
    },
    label: {
      base: {
        truncate: true,
      },
    },
    trailing: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
      },
    },
    spinner: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: t.control.iconSm,
        textSize: t.fontSize.xs,
        textColor: t.colors.accent,
        pendingIndicator: {
          frameMs: t.motion.spinnerFrameMs,
          staticMark: '…',
          color: t.colors.accent,
        },
      },
    },
  };
}

function buildNeutralSwitchSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = standardFocusRing(t);
  return {
    root: {
      base: {
        minHeight: t.density.regular.hitH,
        gap: t.space.s8,
        padding: { x: t.space.s4, y: t.space.s2 },
        alignItems: 'center',
        radius: t.radius.sm,
        cursor: 'pointer',
      },
      densities: {
        compact: {
          minHeight: t.density.compact.hitH,
        },
        regular: {
          minHeight: t.density.regular.hitH,
        },
      },
      states: {
        readonly: {
          cursor: 'default',
        },
        focused: {
          focusRing,
        },
        disabled: {
          opacity: t.opacity.disabled,
          cursor: 'not-allowed',
        },
      },
    },
    track: {
      base: {
        position: 'relative',
        width: t.control.switchTrackW,
        height: t.control.switchTrackH,
        padding: t.space.s2,
        alignItems: 'center',
        bg: t.colors.well,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.edge,
        radius: t.radius.pill,
        flexShrink: t.space.s0,
        hover: {
          borderColor: t.colors.foreground,
        },
      },
      densities: {
        compact: {
          width: t.density.compact.switchTrackW,
          height: t.density.compact.switchTrackH,
        },
        regular: {
          width: t.density.regular.switchTrackW,
          height: t.density.regular.switchTrackH,
        },
      },
      tones: {
        neutral: {},
        accent: {},
        success: {},
        warning: {},
        danger: {},
        info: {},
      },
      states: {
        checked: {
          bg: t.colors.accent,
          borderColor: t.colors.accent,
        },
        readonly: {
          hover: null,
        },
        disabled: {
          hover: null,
        },
      },
      compoundStates: {
        'success:checked': {
          bg: t.colors.success,
          borderColor: t.colors.success,
        },
        'warning:checked': {
          bg: t.colors.warning,
          borderColor: t.colors.warning,
        },
        'danger:checked': {
          bg: t.colors.danger,
          borderColor: t.colors.danger,
        },
        'neutral:checked': {
          bg: t.colors.solid,
          borderColor: t.colors.solid,
        },
      },
    },
    thumb: {
      base: {
        position: 'absolute',
        width: t.control.switchThumbSize,
        height: t.control.switchThumbSize,
        inset: { left: t.control.switchThumbOffsetOff, top: t.control.switchThumbOffsetOff },
        bg: t.colors.soft,
        radius: t.radius.pill,
        transitions: [
          {
            property: 'left',
            duration: t.motion.fastMs,
            easing: 'ease-out',
          },
        ],
      },
      densities: {
        compact: {
          width: t.density.compact.switchThumb,
          height: t.density.compact.switchThumb,
          inset: {
            left: t.density.compact.switchThumbOffsetOff,
            top: t.density.compact.switchThumbOffsetOff,
          },
        },
        regular: {
          width: t.density.regular.switchThumb,
          height: t.density.regular.switchThumb,
          inset: {
            left: t.density.regular.switchThumbOffsetOff,
            top: t.density.regular.switchThumbOffsetOff,
          },
        },
      },
      states: {
        checked: {
          inset: { left: t.control.switchThumbOffsetOn, top: t.control.switchThumbOffsetOff },
          bg: t.colors.accentForeground,
        },
        disabled: {
          bg: t.colors.disabled,
        },
      },
      whenStates: [
        {
          all: ['checked'],
          density: 'compact',
          style: {
            inset: {
              left: t.density.compact.switchThumbOffsetOn,
              top: t.density.compact.switchThumbOffsetOff,
            },
          },
        },
        {
          all: ['checked'],
          density: 'regular',
          style: {
            inset: {
              left: t.density.regular.switchThumbOffsetOn,
              top: t.density.regular.switchThumbOffsetOff,
            },
          },
        },
        {
          all: ['checked', 'disabled'],
          style: {
            bg: t.colors.well,
          },
        },
      ],
      compoundStates: {
        'neutral:checked': {
          bg: t.colors.solidForeground,
        },
      },
    },
    label: {
      base: {
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
      },
      sizes: {
        xs: { textSize: t.fontSize.xs },
        sm: { textSize: t.fontSize.xs },
        md: { textSize: t.fontSize.sm },
        lg: { textSize: t.fontSize.md },
      },
      states: {
        disabled: {
          textColor: t.colors.dim,
        },
      },
    },
    description: {
      base: {
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
      },
      states: {
        disabled: {
          textColor: t.colors.disabled,
        },
      },
    },
    spinner: {
      base: {
        flexShrink: t.space.s0,
        textSize: t.fontSize.xs,
        textColor: t.colors.accent,
        pendingIndicator: {
          frameMs: t.motion.spinnerFrameMs,
          staticMark: '…',
          color: t.colors.accent,
        },
      },
    },
  };
}

function buildNeutralAccordionSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = standardFocusRing(t);
  return {
    root: {
      base: {
        width: 'full',
        bg: t.colors.surface,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
      },
      variants: {
        default: {},
        ghost: {
          bg: t.colors.transparent,
          borderWidth: t.stroke.none,
        },
        separated: {
          bg: t.colors.transparent,
          borderWidth: t.stroke.none,
          gap: t.space.s6,
        },
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    item: {
      base: {
        width: 'full',
        borderWidth: { bottom: t.stroke.hairline },
        borderColor: t.colors.border,
      },
      variants: {
        separated: {
          bg: t.colors.surface,
          borderWidth: t.stroke.hairline,
          borderColor: t.colors.border,
          radius: t.radius.sm,
        },
      },
      states: {
        disabled: {
          opacity: t.opacity.disabled,
        },
      },
    },
    header: {
      base: {
        width: 'full',
      },
    },
    trigger: {
      base: {
        width: 'full',
        minHeight: t.control.mdH,
        padding: { x: t.space.s12, y: t.space.s8 },
        gap: t.space.s8,
        alignItems: 'center',
        justifyContent: 'between',
        bg: t.colors.transparent,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        fontWeight: t.fontWeight.medium,
        cursor: 'pointer',
        hover: {
          bg: t.colors.hover,
        },
      },
      densities: {
        compact: {
          minHeight: t.density.compact.rowH,
          padding: { x: t.density.compact.rowInsetX, y: t.space.s6 },
        },
        regular: {
          minHeight: t.density.regular.rowH,
          padding: { x: t.density.regular.rowInsetX, y: t.space.s8 },
        },
      },
      sizes: {
        xs: {
          minHeight: t.control.xsH,
          padding: { x: t.space.s8, y: t.space.s4 },
          textSize: t.fontSize.xs,
        },
        sm: {
          minHeight: t.control.smH,
          padding: { x: t.space.s10, y: t.space.s6 },
          textSize: t.fontSize.xs,
        },
        md: {
          minHeight: t.control.mdH,
          padding: { x: t.space.s12, y: t.space.s8 },
          textSize: t.fontSize.sm,
        },
        lg: {
          minHeight: t.control.lgH,
          padding: { x: t.space.s16, y: t.space.s10 },
          textSize: t.fontSize.md,
        },
      },
      states: {
        open: {
          bg: t.colors.raised,
        },
        selected: {
          bg: t.colors.selected,
          edgeRules: {
            left: { width: t.stroke.strong, color: t.colors.accent },
          },
        },
        focused: {
          focusRing,
        },
        disabled: {
          textColor: t.colors.dim,
          cursor: 'not-allowed',
          hover: null,
        },
      },
      whenStates: [
        {
          all: ['open', 'selected'],
          style: {
            bg: t.colors.selected,
            edgeRules: {
              left: { width: t.stroke.strong, color: t.colors.accent },
            },
          },
        },
        {
          all: ['selected', 'focused'],
          style: {
            focusRing: {
              ...focusRing,
              inset: t.stroke.strong,
            },
          },
        },
      ],
    },
    identity: {
      base: {
        flexShrink: t.space.s0,
        alignItems: 'center',
        justifyContent: 'center',
        textColor: t.colors.soft,
      },
    },
    title: {
      base: {
        flexGrow: t.space.s1,
        truncate: true,
      },
    },
    count: {
      base: {
        flexShrink: t.space.s0,
        textColor: t.colors.soft,
        textSize: t.fontSize.xs,
        fontWeight: t.fontWeight.medium,
      },
    },
    status: {
      base: {
        flexShrink: t.space.s0,
        textColor: t.colors.info,
        textSize: t.fontSize.xs,
        fontWeight: t.fontWeight.semibold,
      },
      tones: {
        neutral: { textColor: t.colors.soft },
        accent: { textColor: t.colors.accent },
        info: { textColor: t.colors.info },
        success: { textColor: t.colors.success },
        warning: { textColor: t.colors.warning },
        danger: { textColor: t.colors.danger },
      },
    },
    spinner: {
      base: {
        flexShrink: t.space.s0,
        textSize: t.fontSize.xs,
        textColor: t.colors.accent,
        pendingIndicator: {
          frameMs: t.motion.spinnerFrameMs,
          staticMark: '…',
          color: t.colors.accent,
        },
      },
    },
    indicator: {
      base: {
        flexShrink: t.space.s0,
        textColor: t.colors.muted,
        textSize: t.fontSize.xs,
        glyph: {
          orientation: 'right',
          color: t.colors.soft,
          size: t.density.regular.indicator,
        },
      },
      densities: {
        compact: {
          glyph: { size: t.density.compact.indicator },
        },
        regular: {
          glyph: { size: t.density.regular.indicator },
        },
      },
      states: {
        closed: {
          glyph: {
            orientation: 'right',
            color: t.colors.soft,
          },
        },
        open: {
          textColor: t.colors.foreground,
          glyph: {
            orientation: 'down',
            color: t.colors.foreground,
          },
        },
        disabled: {
          textColor: t.colors.dim,
          glyph: {
            color: t.colors.disabled,
          },
        },
      },
    },
    panel: {
      base: {
        width: 'full',
        padding: { x: t.space.s12, y: t.space.s10 },
        gap: t.space.s6,
        bg: t.colors.surface,
        borderWidth: { top: t.stroke.hairline },
        borderColor: t.colors.border,
        textColor: t.colors.muted,
        textSize: t.fontSize.sm,
      },
    },
  };
}

function buildNeutralFallbackSkin(t: KitTokens): ComponentSkinParts {
  const focusRing = standardFocusRing(t);
  return {
    root: {
      base: {
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
      },
      states: {
        focused: { focusRing },
        disabled: { opacity: t.opacity.disabled },
      },
    },
    trigger: {
      base: {
        padding: { x: t.space.s10, y: t.space.s6 },
        bg: t.colors.raised,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
        cursor: 'pointer',
        hover: { bg: t.colors.hover },
      },
      states: {
        focused: { focusRing },
        disabled: { opacity: t.opacity.disabled, cursor: 'not-allowed', hover: null },
      },
    },
    item: {
      base: {
        padding: { x: t.space.s8, y: t.space.s5 },
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
      },
      states: {
        selected: { bg: t.colors.selected },
        highlighted: { bg: t.colors.hover },
        focused: { focusRing },
        disabled: { opacity: t.opacity.disabled },
      },
    },
    panel: {
      base: {
        padding: t.space.s10,
        bg: t.colors.surface,
        borderWidth: t.stroke.hairline,
        borderColor: t.colors.border,
        radius: t.radius.sm,
      },
    },
    label: {
      base: {
        textColor: t.colors.foreground,
        textSize: t.fontSize.sm,
      },
    },
  };
}
