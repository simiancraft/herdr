import { defineSkin } from '../contract.ts';
import { accordion } from './accordion.ts';
import { alert } from './alert.ts';
import { avatar } from './avatar.ts';
import { badge } from './badge.ts';
import { breadcrumb } from './breadcrumb.ts';
import { button } from './button.ts';
import { calendar } from './calendar.ts';
import { card } from './card.ts';
import { carousel } from './carousel.ts';
import { checkbox } from './checkbox.ts';
import { collapsible } from './collapsible.ts';
import { dialog } from './dialog.ts';
import { drawer } from './drawer.ts';
import { emptyState } from './empty-state.ts';
import { hoverCard } from './hover-card.ts';
import { keyboardHint } from './keyboard-hint.ts';
import { label } from './label.ts';
import { labelValue } from './label-value.ts';
import { listItem } from './list-item.ts';
import { listbox } from './listbox.ts';
import { menu } from './menu.ts';
import { meter } from './meter.ts';
import { pagination } from './pagination.ts';
import { panel } from './panel.ts';
import { popover } from './popover.ts';
import { progress } from './progress.ts';
import { radio } from './radio.ts';
import { rating } from './rating.ts';
import { resizable } from './resizable.ts';
import { scrollArea } from './scroll-area.ts';
import { segmentedControl } from './segmented-control.ts';
import { separator } from './separator.ts';
import { skeleton } from './skeleton.ts';
import { slider } from './slider.ts';
import { spinner } from './spinner.ts';
import { stepper } from './stepper.ts';
import { switchSkin } from './switch.ts';
import { table } from './table.ts';
import { tabs } from './tabs.ts';
import { tag } from './tag.ts';
import { timeline } from './timeline.ts';
import { toast } from './toast.ts';
import { toggle } from './toggle.ts';
import { toolbar } from './toolbar.ts';
import { tooltip } from './tooltip.ts';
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
    resizable,
    carousel,
    timeline,
    stepper,
  },
});
