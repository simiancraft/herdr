import type { Color, NativeElement } from 'gpui-kit';
import { div, svg } from 'gpui-kit';
import { HEADING_FONT } from './tokens.ts';

// Earth Orbiter Regular title artwork. GPUI can tint SVG masks without a local font install.
// Each entry pairs a file stem with the ink width divided by its height.
const titles = new Map<string, readonly [string, number]>([
  ['SETTINGS', ['settings', 8.5623]],
  ['Guide', ['guide', 5.4081]],
  ['TREE', ['tree', 3.9937]],
  ['UNIVERSE', ['universe', 8.278]],
  ['GALAXY', ['galaxy', 6.3333]],
  ['SYSTEM', ['system', 6.6]],
  ['PLANET', ['planet', 6.0538]],
  ['FACTORIES', ['factories', 9.2708]],
  ['FACTORY', ['factory', 7.3408]],
  ['AGENTS', ['agents', 6.2307]],
  ['EVENTS', ['events', 6.0538]],
  ['DEBUG', ['debug', 5.419]],
  ['COMPONENTS', ['components', 11.2234]],
  ['About Simian Space', ['about-simian-space', 18.631]],
  ['Simian Herdr UI', ['simian-herdr-ui', 15.1964]],
  ['Accordion', ['accordion', 9.7634]],
  ['Alert', ['alert', 4.9791]],
  ['Avatar', ['avatar', 6.2066]],
  ['Badge', ['badge', 5.1146]],
  ['Breadcrumb', ['breadcrumb', 10.9271]],
  ['Button', ['button', 6.6682]],
  ['Card', ['card', 4.2009]],
  ['Carousel', ['carousel', 8.381]],
  ['Checkbox', ['checkbox', 8.9081]],
  ['Collapsible', ['collapsible', 11.1652]],
  ['Empty State', ['empty-state', 11.1928]],
  ['Keyboard Hint', ['keyboard-hint', 13.2485]],
  ['Label', ['label', 4.8371]],
  ['Label Value', ['label-value', 10.2863]],
  ['List Item', ['list-item', 9.1679]],
  ['Meter', ['meter', 5.4244]],
  ['Pagination', ['pagination', 10.7039]],
  ['Panel', ['panel', 5.0015]],
  ['Progress', ['progress', 8.6153]],
  ['Radio', ['radio', 5.25]],
  ['Rating', ['rating', 6.2812]],
  ['Resizable', ['resizable', 9.0344]],
  ['Scroll Area', ['scroll-area', 10.9226]],
  ['Segmented Control', ['segmented-control', 18.0137]],
  ['Separator', ['separator', 9.4167]],
  ['Skeleton', ['skeleton', 8.4751]],
  ['Slider', ['slider', 6.2374]],
  ['Spinner', ['spinner', 7.5487]],
  ['Stepper', ['stepper', 7.3318]],
  ['Switch', ['switch', 6.4732]],
  ['Tabs', ['tabs', 4.0837]],
  ['Tag', ['tag', 3.0908]],
  ['Timeline', ['timeline', 8.5282]],
  ['Toggle', ['toggle', 6.3894]],
  ['Toolbar', ['toolbar', 7.3259]],
  ['Tooltip', ['tooltip', 7.553]],
  ['Date Input', ['date-input', 9.9985]],
  ['Field', ['field', 5.0314]],
  ['File Input', ['file-input', 10.1581]],
  ['Galactic Backdrop', ['galactic-backdrop', 17.7723]],
  ['Input', ['input', 5.4836]],
  ['Number Input', ['number-input', 12.8556]],
  ['Password Input', ['password-input', 14.6786]],
  ['Search', ['search', 6.1845]],
  ['Table', ['table', 4.9372]],
  ['Textarea', ['textarea', 8.272]],
  ['Time Input', ['time-input', 10.4878]],
  ['Token Input', ['token-input', 11.6729]],
  ['Popover', ['popover', 7.3289]],
  ['Hover Card', ['hover-card', 9.7094]],
  ['Dialog', ['dialog', 6.2545]],
  ['Drawer', ['drawer', 6.4425]],
  ['Menu', ['menu', 4.6231]],
  ['Toast', ['toast', 5.2054]],
  ['Listbox', ['listbox', 7.4953]],
  ['Calendar', ['calendar', 8.3452]],
  ['Virtual List', ['virtual-list', 11.4858]],
  ['Trigger Menu', ['trigger-menu', 12.6809]],
  ['Menubar', ['menubar', 7.7798]],
  ['Navigation Menu', ['navigation-menu', 15.3832]],
  ['Alert Dialog', ['alert-dialog', 11.9985]],
  ['Select', ['select', 6.1153]],
  ['Combobox', ['combobox', 9.2295]],
  ['Autocomplete', ['autocomplete', 13.0164]],
  ['Command', ['command', 8.3289]],
  ['Date Picker', ['date-picker', 10.8854]],
  ['Color Picker', ['color-picker', 12.6589]],
  ['Tree', ['tree', 3.9937]],
  ['Chart Tooltip', ['chart-tooltip', 13.2515]],
  ['Sparkline', ['sparkline', 9.2616]],
  ['Viewport', ['viewport', 8.2265]],
  ['Flow Graph', ['flow-graph', 10.1979]],
  ['Image Cropper', ['image-cropper', 13.4702]],
  ['Line Chart', ['line-chart', 9.8423]],
  ['Area Chart', ['area-chart', 10.122]],
  ['Bar Chart', ['bar-chart', 9.0387]],
  ['Pie Chart', ['pie-chart', 8.8333]],
  ['Radar Chart', ['radar-chart', 11.2634]],
  ['Radial Chart', ['radial-chart', 12.1935]],
  ['Preferences', ['preferences', 11.4751]],
]);

/** Fixed display titles keep their accessible names. New labels fall back to live text. */
export function displayTitle(label: string, height: number, color: Color): NativeElement {
  const asset = titles.get(label);
  if (!asset)
    return div()
      .font_family(HEADING_FONT)
      .text_size(height + 3)
      .text_color(color)
      .truncate()
      .child(label);
  const [slug, ratio] = asset;
  return svg(`mods/simian-space/title-${slug}.svg`)
    .accessibility_label(label)
    .flex_none()
    .w(Math.round(height * ratio))
    .h(height)
    .text_color(color);
}
