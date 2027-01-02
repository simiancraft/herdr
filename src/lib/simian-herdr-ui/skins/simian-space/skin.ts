import { defineSkin } from '../contract.ts';
import { accordion } from './accordion.ts';
import { alert } from './alert.ts';
import { alertDialog } from './alert-dialog.ts';
import { areaChart } from './area-chart.ts';
import { artRow } from './art-row.ts';
import { autocomplete } from './autocomplete.ts';
import { avatar } from './avatar.ts';
import { badge } from './badge.ts';
import { barChart } from './bar-chart.ts';
import { breadcrumb } from './breadcrumb.ts';
import { button } from './button.ts';
import { calendar } from './calendar.ts';
import { card } from './card.ts';
import { carousel } from './carousel.ts';
import { chartTooltip } from './chart-tooltip.ts';
import { checkbox } from './checkbox.ts';
import { collapsible } from './collapsible.ts';
import { colorPicker } from './color-picker.ts';
import { combobox } from './combobox.ts';
import { command } from './command.ts';
import { datePicker } from './date-picker.ts';
import { dialog } from './dialog.ts';
import { drawer } from './drawer.ts';
import { emptyState } from './empty-state.ts';
import { flowGraph } from './flow-graph.ts';
import { hoverCard } from './hover-card.ts';
import { imageCropper } from './image-cropper.ts';
import { keyboardHint } from './keyboard-hint.ts';
import { label } from './label.ts';
import { labelValue } from './label-value.ts';
import { laneChart } from './lane-chart.ts';
import { lineChart } from './line-chart.ts';
import { listItem } from './list-item.ts';
import { listbox } from './listbox.ts';
import { menu } from './menu.ts';
import { menubar } from './menubar.ts';
import { meter } from './meter.ts';
import { momentRows } from './moment-rows.ts';
import { navigationMenu } from './navigation-menu.ts';
import { pagination } from './pagination.ts';
import { panel } from './panel.ts';
import { pieChart } from './pie-chart.ts';
import { popover } from './popover.ts';
import { preferences } from './preferences.ts';
import { progress } from './progress.ts';
import { radarChart } from './radar-chart.ts';
import { radialChart } from './radial-chart.ts';
import { radio } from './radio.ts';
import { rangeStrip } from './range-strip.ts';
import { rating } from './rating.ts';
import { resizable } from './resizable.ts';
import { scrollArea } from './scroll-area.ts';
import { segmentedControl } from './segmented-control.ts';
import { select } from './select.ts';
import { separator } from './separator.ts';
import { skeleton } from './skeleton.ts';
import { slider } from './slider.ts';
import { sparkline } from './sparkline.ts';
import { spinner } from './spinner.ts';
import { stat } from './stat.ts';
import { stepper } from './stepper.ts';
import { switchSkin } from './switch.ts';
import { table } from './table.ts';
import { tabs } from './tabs.ts';
import { tag } from './tag.ts';
import { tickStrip } from './tick-strip.ts';
import { timeline } from './timeline.ts';
import { toast } from './toast.ts';
import { toggle } from './toggle.ts';
import { toolbar } from './toolbar.ts';
import { tooltip } from './tooltip.ts';
import { tree } from './tree.ts';
import { trendChart } from './trend-chart.ts';
import { triggerMenu } from './trigger-menu.ts';
import { viewport } from './viewport.ts';
import { virtualList } from './virtual-list.ts';
export const SIMIAN_SPACE_SKIN = defineSkin({
  name: 'simian-space',
  components: {
    button,
    switch: switchSkin,
    accordion,
    meter,
    progress,
    toggle,
    checkbox,
    tabs,
    table,
    'area-chart': areaChart,
    'bar-chart': barChart,
    'pie-chart': pieChart,
    'radar-chart': radarChart,
    'radial-chart': radialChart,
    preferences,

    'chart-tooltip': chartTooltip,
    sparkline,
    'trend-chart': trendChart,
    'tick-strip': tickStrip,
    'moment-rows': momentRows,
    'range-strip': rangeStrip,
    stat,
    viewport,
    'flow-graph': flowGraph,
    'image-cropper': imageCropper,
    'lane-chart': laneChart,
    'line-chart': lineChart,

    'trigger-menu': triggerMenu,
    menubar,
    'navigation-menu': navigationMenu,
    'alert-dialog': alertDialog,
    select,
    combobox,
    autocomplete,
    command,
    'date-picker': datePicker,
    'color-picker': colorPicker,
    tree,

    popover,
    'hover-card': hoverCard,
    dialog,
    drawer,
    menu,
    toast,
    listbox,
    calendar,
    'virtual-list': virtualList,

    separator,
    collapsible,
    radio,
    'segmented-control': segmentedControl,
    slider,
    avatar,
    rating,
    pagination,
    toolbar,
    panel,
    tag,
    tooltip,
    label,
    badge,
    'label-value': labelValue,
    breadcrumb,
    alert,
    'empty-state': emptyState,
    skeleton,
    spinner,
    'keyboard-hint': keyboardHint,
    'scroll-area': scrollArea,
    card,
    'list-item': listItem,
    'art-row': artRow,
    resizable,
    carousel,
    timeline,
    stepper,
  },
});
