import { defineSkin } from '../contract.ts';
import { accordion } from './accordion.ts';
import { avatar } from './avatar.ts';
import { button } from './button.ts';
import { checkbox } from './checkbox.ts';
import { collapsible } from './collapsible.ts';
import { meter } from './meter.ts';
import { pagination } from './pagination.ts';
import { progress } from './progress.ts';
import { radio } from './radio.ts';
import { rating } from './rating.ts';
import { segmentedControl } from './segmented-control.ts';
import { separator } from './separator.ts';
import { slider } from './slider.ts';
import { switchSkin } from './switch.ts';
import { tabs } from './tabs.ts';
import { toggle } from './toggle.ts';
import { toolbar } from './toolbar.ts';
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
    separator,
    collapsible,
    radio,
    'segmented-control': segmentedControl,
    slider,
    avatar,
    rating,
    pagination,
    toolbar,
  },
});
