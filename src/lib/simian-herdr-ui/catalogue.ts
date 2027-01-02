/**
 * Canonical catalogue of every component registered in `simian-herdr-ui`
 * together with its kitchen-sink scenes.
 *
 * Read by the Debug screen's Components kitchen sink and enforced by
 * `tests/lib/simian-herdr-ui/structure.test.ts` so no component folder can
 * exist without a catalogue entry and rendered scenes.
 */

import { ACCORDION_CATALOGUE_ENTRY } from './components/accordion/scene.ts';
import { ALERT_CATALOGUE_ENTRY } from './components/alert/scene.ts';
import { ALERT_DIALOG_CATALOGUE_ENTRY } from './components/alert-dialog/scene.ts';
import { AREA_CHART_CATALOGUE_ENTRY } from './components/area-chart/scene.ts';
import { ART_ROW_CATALOGUE_ENTRY } from './components/art-row/scene.ts';
import { AUTOCOMPLETE_CATALOGUE_ENTRY } from './components/autocomplete/scene.ts';
import { AVATAR_CATALOGUE_ENTRY } from './components/avatar/scene.ts';
import { BADGE_CATALOGUE_ENTRY } from './components/badge/scene.ts';
import { BAR_CHART_CATALOGUE_ENTRY } from './components/bar-chart/scene.ts';
import { BREADCRUMB_CATALOGUE_ENTRY } from './components/breadcrumb/scene.ts';
import { BUTTON_CATALOGUE_ENTRY } from './components/button/scene.ts';
import { CALENDAR_CATALOGUE_ENTRY } from './components/calendar/scene.ts';
import { CARD_CATALOGUE_ENTRY } from './components/card/scene.ts';
import { CAROUSEL_CATALOGUE_ENTRY } from './components/carousel/scene.ts';
import { CHART_TOOLTIP_CATALOGUE_ENTRY } from './components/chart-tooltip/scene.ts';
import { CHECKBOX_CATALOGUE_ENTRY } from './components/checkbox/scene.ts';
import { COLLAPSIBLE_CATALOGUE_ENTRY } from './components/collapsible/scene.ts';
import { COLOR_PICKER_CATALOGUE_ENTRY } from './components/color-picker/scene.ts';
import { COMBOBOX_CATALOGUE_ENTRY } from './components/combobox/scene.ts';
import { COMMAND_CATALOGUE_ENTRY } from './components/command/scene.ts';
import { DATE_INPUT_CATALOGUE_ENTRY } from './components/date-input/scene.ts';
import { DATE_PICKER_CATALOGUE_ENTRY } from './components/date-picker/scene.ts';
import { DIALOG_CATALOGUE_ENTRY } from './components/dialog/scene.ts';
import { DRAWER_CATALOGUE_ENTRY } from './components/drawer/scene.ts';
import { EMPTY_STATE_CATALOGUE_ENTRY } from './components/empty-state/scene.ts';
import { FIELD_CATALOGUE_ENTRY } from './components/field/scene.ts';
import { FILE_INPUT_CATALOGUE_ENTRY } from './components/file-input/scene.ts';
import { FLOW_GRAPH_CATALOGUE_ENTRY } from './components/flow-graph/scene.ts';
import { GALACTIC_BACKDROP_CATALOGUE_ENTRY } from './components/galactic-backdrop/scene.ts';
import { HOVER_CARD_CATALOGUE_ENTRY } from './components/hover-card/scene.ts';
import { IMAGE_CROPPER_CATALOGUE_ENTRY } from './components/image-cropper/scene.ts';
import { INPUT_CATALOGUE_ENTRY } from './components/input/scene.ts';
import { KEYBOARD_HINT_CATALOGUE_ENTRY } from './components/keyboard-hint/scene.ts';
import { LABEL_CATALOGUE_ENTRY } from './components/label/scene.ts';
import { LABEL_VALUE_CATALOGUE_ENTRY } from './components/label-value/scene.ts';
import { LANE_CHART_CATALOGUE_ENTRY } from './components/lane-chart/scene.ts';
import { LINE_CHART_CATALOGUE_ENTRY } from './components/line-chart/scene.ts';
import { LIST_ITEM_CATALOGUE_ENTRY } from './components/list-item/scene.ts';
import { LISTBOX_CATALOGUE_ENTRY } from './components/listbox/scene.ts';
import { MENU_CATALOGUE_ENTRY } from './components/menu/scene.ts';
import { MENUBAR_CATALOGUE_ENTRY } from './components/menubar/scene.ts';
import { METER_CATALOGUE_ENTRY } from './components/meter/scene.ts';
import { MOMENT_ROWS_CATALOGUE_ENTRY } from './components/moment-rows/scene.ts';
import { NAVIGATION_MENU_CATALOGUE_ENTRY } from './components/navigation-menu/scene.ts';
import { NUMBER_INPUT_CATALOGUE_ENTRY } from './components/number-input/scene.ts';
import { PAGINATION_CATALOGUE_ENTRY } from './components/pagination/scene.ts';
import { PANEL_CATALOGUE_ENTRY } from './components/panel/scene.ts';
import { PASSWORD_INPUT_CATALOGUE_ENTRY } from './components/password-input/scene.ts';
import { PIE_CHART_CATALOGUE_ENTRY } from './components/pie-chart/scene.ts';
import { POPOVER_CATALOGUE_ENTRY } from './components/popover/scene.ts';
import { PREFERENCES_CATALOGUE_ENTRY } from './components/preferences/scene.ts';
import { PROGRESS_CATALOGUE_ENTRY } from './components/progress/scene.ts';
import { RADAR_CHART_CATALOGUE_ENTRY } from './components/radar-chart/scene.ts';
import { RADIAL_CHART_CATALOGUE_ENTRY } from './components/radial-chart/scene.ts';
import { RADIO_CATALOGUE_ENTRY } from './components/radio/scene.ts';
import { RANGE_STRIP_CATALOGUE_ENTRY } from './components/range-strip/scene.ts';
import { RATING_CATALOGUE_ENTRY } from './components/rating/scene.ts';
import { RESIZABLE_CATALOGUE_ENTRY } from './components/resizable/scene.ts';
import type { KitCatalogueEntry } from './components/scene-types.ts';
import { SCROLL_AREA_CATALOGUE_ENTRY } from './components/scroll-area/scene.ts';
import { SEARCH_CATALOGUE_ENTRY } from './components/search/scene.ts';
import { SEGMENTED_CONTROL_CATALOGUE_ENTRY } from './components/segmented-control/scene.ts';
import { SELECT_CATALOGUE_ENTRY } from './components/select/scene.ts';
import { SEPARATOR_CATALOGUE_ENTRY } from './components/separator/scene.ts';
import { SKELETON_CATALOGUE_ENTRY } from './components/skeleton/scene.ts';
import { SLIDER_CATALOGUE_ENTRY } from './components/slider/scene.ts';
import { SPARKLINE_CATALOGUE_ENTRY } from './components/sparkline/scene.ts';
import { SPINNER_CATALOGUE_ENTRY } from './components/spinner/scene.ts';
import { STAT_CATALOGUE_ENTRY } from './components/stat/scene.ts';
import { STEPPER_CATALOGUE_ENTRY } from './components/stepper/scene.ts';
import { SWITCH_CATALOGUE_ENTRY } from './components/switch/scene.ts';
import { TABLE_CATALOGUE_ENTRY } from './components/table/scene.ts';
import { TABS_CATALOGUE_ENTRY } from './components/tabs/scene.ts';
import { TAG_CATALOGUE_ENTRY } from './components/tag/scene.ts';
import { TEXTAREA_CATALOGUE_ENTRY } from './components/textarea/scene.ts';
import { TICK_STRIP_CATALOGUE_ENTRY } from './components/tick-strip/scene.ts';
import { TIME_INPUT_CATALOGUE_ENTRY } from './components/time-input/scene.ts';
import { TIMELINE_CATALOGUE_ENTRY } from './components/timeline/scene.ts';
import { TOAST_CATALOGUE_ENTRY } from './components/toast/scene.ts';
import { TOGGLE_CATALOGUE_ENTRY } from './components/toggle/scene.ts';
import { TOKEN_INPUT_CATALOGUE_ENTRY } from './components/token-input/scene.ts';
import { TOOLBAR_CATALOGUE_ENTRY } from './components/toolbar/scene.ts';
import { TOOLTIP_CATALOGUE_ENTRY } from './components/tooltip/scene.ts';
import { TREE_CATALOGUE_ENTRY } from './components/tree/scene.ts';
import { TREND_CHART_CATALOGUE_ENTRY } from './components/trend-chart/scene.ts';
import { TRIGGER_MENU_CATALOGUE_ENTRY } from './components/trigger-menu/scene.ts';
import { VIEWPORT_CATALOGUE_ENTRY } from './components/viewport/scene.ts';
import { VIRTUAL_LIST_CATALOGUE_ENTRY } from './components/virtual-list/scene.ts';

export const KIT_CATALOGUE: readonly KitCatalogueEntry[] = [
  BUTTON_CATALOGUE_ENTRY,
  SWITCH_CATALOGUE_ENTRY,
  ACCORDION_CATALOGUE_ENTRY,
  METER_CATALOGUE_ENTRY,
  PROGRESS_CATALOGUE_ENTRY,
  TOGGLE_CATALOGUE_ENTRY,
  CHECKBOX_CATALOGUE_ENTRY,
  RADIO_CATALOGUE_ENTRY,
  SEGMENTED_CONTROL_CATALOGUE_ENTRY,
  TABS_CATALOGUE_ENTRY,
  SEPARATOR_CATALOGUE_ENTRY,
  COLLAPSIBLE_CATALOGUE_ENTRY,
  SLIDER_CATALOGUE_ENTRY,
  AVATAR_CATALOGUE_ENTRY,
  RATING_CATALOGUE_ENTRY,
  PAGINATION_CATALOGUE_ENTRY,
  TOOLBAR_CATALOGUE_ENTRY,
  LABEL_CATALOGUE_ENTRY,
  BADGE_CATALOGUE_ENTRY,
  TAG_CATALOGUE_ENTRY,
  PANEL_CATALOGUE_ENTRY,
  LABEL_VALUE_CATALOGUE_ENTRY,
  BREADCRUMB_CATALOGUE_ENTRY,
  ALERT_CATALOGUE_ENTRY,
  EMPTY_STATE_CATALOGUE_ENTRY,
  SKELETON_CATALOGUE_ENTRY,
  SPINNER_CATALOGUE_ENTRY,
  KEYBOARD_HINT_CATALOGUE_ENTRY,
  SCROLL_AREA_CATALOGUE_ENTRY,
  TOOLTIP_CATALOGUE_ENTRY,
  CARD_CATALOGUE_ENTRY,
  LIST_ITEM_CATALOGUE_ENTRY,
  ART_ROW_CATALOGUE_ENTRY,
  RESIZABLE_CATALOGUE_ENTRY,
  CAROUSEL_CATALOGUE_ENTRY,
  TIMELINE_CATALOGUE_ENTRY,
  STEPPER_CATALOGUE_ENTRY,
  INPUT_CATALOGUE_ENTRY,
  TEXTAREA_CATALOGUE_ENTRY,
  NUMBER_INPUT_CATALOGUE_ENTRY,
  FIELD_CATALOGUE_ENTRY,
  SEARCH_CATALOGUE_ENTRY,
  DATE_INPUT_CATALOGUE_ENTRY,
  TIME_INPUT_CATALOGUE_ENTRY,
  FILE_INPUT_CATALOGUE_ENTRY,
  TOKEN_INPUT_CATALOGUE_ENTRY,
  PASSWORD_INPUT_CATALOGUE_ENTRY,
  TABLE_CATALOGUE_ENTRY,
  POPOVER_CATALOGUE_ENTRY,
  HOVER_CARD_CATALOGUE_ENTRY,
  DIALOG_CATALOGUE_ENTRY,
  DRAWER_CATALOGUE_ENTRY,
  MENU_CATALOGUE_ENTRY,
  TOAST_CATALOGUE_ENTRY,
  LISTBOX_CATALOGUE_ENTRY,
  CALENDAR_CATALOGUE_ENTRY,
  VIRTUAL_LIST_CATALOGUE_ENTRY,
  TRIGGER_MENU_CATALOGUE_ENTRY,
  MENUBAR_CATALOGUE_ENTRY,
  DATE_PICKER_CATALOGUE_ENTRY,
  TREE_CATALOGUE_ENTRY,
  COMBOBOX_CATALOGUE_ENTRY,
  AUTOCOMPLETE_CATALOGUE_ENTRY,
  COLOR_PICKER_CATALOGUE_ENTRY,
  ALERT_DIALOG_CATALOGUE_ENTRY,
  COMMAND_CATALOGUE_ENTRY,
  NAVIGATION_MENU_CATALOGUE_ENTRY,
  SELECT_CATALOGUE_ENTRY,
  GALACTIC_BACKDROP_CATALOGUE_ENTRY,
  CHART_TOOLTIP_CATALOGUE_ENTRY,
  SPARKLINE_CATALOGUE_ENTRY,
  VIEWPORT_CATALOGUE_ENTRY,
  FLOW_GRAPH_CATALOGUE_ENTRY,
  IMAGE_CROPPER_CATALOGUE_ENTRY,
  LINE_CHART_CATALOGUE_ENTRY,
  AREA_CHART_CATALOGUE_ENTRY,
  BAR_CHART_CATALOGUE_ENTRY,
  PIE_CHART_CATALOGUE_ENTRY,
  RADAR_CHART_CATALOGUE_ENTRY,
  RADIAL_CHART_CATALOGUE_ENTRY,
  TICK_STRIP_CATALOGUE_ENTRY,
  RANGE_STRIP_CATALOGUE_ENTRY,
  MOMENT_ROWS_CATALOGUE_ENTRY,
  TREND_CHART_CATALOGUE_ENTRY,
  LANE_CHART_CATALOGUE_ENTRY,
  STAT_CATALOGUE_ENTRY,
  PREFERENCES_CATALOGUE_ENTRY,
];

export const KIT_CATALOGUE_BY_ID: ReadonlyMap<string, KitCatalogueEntry> = new Map(
  KIT_CATALOGUE.map((entry) => [entry.id, entry]),
);
