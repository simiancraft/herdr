import { defineSkin } from '../contract.ts';
import { accordion } from './accordion.ts';
import { alert } from './alert.ts';
import { avatar } from './avatar.ts';
import { badge } from './badge.ts';
import { breadcrumb } from './breadcrumb.ts';
import { button } from './button.ts';
import { card } from './card.ts';
import { carousel } from './carousel.ts';
import { checkbox } from './checkbox.ts';
import { collapsible } from './collapsible.ts';
import { emptyState } from './empty-state.ts';
import { keyboardHint } from './keyboard-hint.ts';
import { label } from './label.ts';
import { labelValue } from './label-value.ts';
import { listItem } from './list-item.ts';
import { meter } from './meter.ts';
import { pagination } from './pagination.ts';
import { panel } from './panel.ts';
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
import { toggle } from './toggle.ts';
import { toolbar } from './toolbar.ts';
import { tooltip } from './tooltip.ts';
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
