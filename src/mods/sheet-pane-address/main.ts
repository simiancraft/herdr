/*!
 * Modified from Herdr's shipped `sheet-pane` mod (herdr-app 0.1.21, Apache-2.0; see LICENSE here).
 * Changes: the header shows the pane's terminal address (with its hc name first when it has one),
 * clicking it copies a line that tells another agent which terminal this is, and the hover buttons
 * open to its left, so it never moves under the pointer. Rewritten in TypeScript.
 */

import { h_flex } from 'gpui-base';
import type { Color, Context, NativeElement } from 'gpui-kit';
import { div, image, svg, View } from 'gpui-kit';
import type { PaneInfo, Program } from 'herdr';
import { hc, home, panes, props, run, settings, terminals, theme } from 'herdr';
import { coreNames, targetText } from './target.ts';

/** The theme colors this header uses. */
type Palette = Record<
  | 'accent'
  | 'background'
  | 'blocked'
  | 'dim'
  | 'done'
  | 'foreground'
  | 'hover'
  | 'muted'
  | 'working',
  Color
>;

/** Herdr types a theme as plain strings, but promises these names in every one, each a hex color. */
const palette = () => theme() as Palette;

/** A mod's pane has no program, whatever the type says: Herdr sets only a few fields for those. */
const programOf = (p: PaneInfo): Program | undefined => p.program;

/** The name `hc` has for a terminal, or null. Herdr passes on what `hc` reports, untyped. */
function hcNameOf(terminal: string): string | null {
  const name: unknown = terminals().find((x) => x.address === terminal)?.name;
  return typeof name === 'string' && name !== '' ? name : null;
}

function icon(program: Program | undefined, size: number, color: Color): NativeElement | null {
  if (!program?.icon) return null;
  return program.tint
    ? svg(program.icon).size(size).flex_none().text_color(color)
    : image(program.icon).w(size).h(size).flex_none();
}

function folder(cwd: string | null): string {
  if (!cwd) return '';
  const h = home();
  return cwd === h ? '~' : cwd.startsWith(`${h}/`) ? `~${cwd.slice(h.length)}` : cwd;
}

/** The palette for a header drawn on the program's own background (`#rrggbb`). */
function programInk(base: Palette, background: string): Palette {
  const channelAt = (i: number) => Number.parseInt(background.slice(i, i + 2), 16);
  const rgb = [channelAt(1), channelAt(3), channelAt(5)] as const;
  const linear = (channel: number) => {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  const light = 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]);
  const black = (light + 0.05) / 0.05;
  const white = 1.05 / (light + 0.05);
  const ink = black >= white ? 0 : 255;
  const mix = (weight: number): Color =>
    `#${rgb
      .map((channel) =>
        Math.round(channel + (ink - channel) * weight)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')}`;
  const foreground = mix(1);
  return {
    ...base,
    foreground,
    muted: foreground,
    dim: mix(0.78),
    hover: mix(0.12),
    accent: foreground,
    working: foreground,
    blocked: foreground,
    done: foreground,
  };
}

export default class Pane extends View {
  private hovered = false;
  /** Shown until the pointer leaves the header. */
  private copied = false;

  private button(
    t: Palette,
    id: string,
    art: string,
    command: string,
    args: Record<string, unknown>,
  ): NativeElement {
    return div()
      .id(id)
      .p(3)
      .rounded(4)
      .text_color(t.dim)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        run(command, args);
      })
      .child(svg(`mods/pane/${art}.svg`).size(14));
  }

  /** Asks for the names on each click: a machine can be added or renamed while the window is open. */
  private copy(cx: Context, terminal: string, title: string | null): void {
    cx.spawn(async (task) => {
      task.write_to_clipboard(targetText({ terminal, title, ...(await coreNames(hc)) }));
      this.copied = true;
      task.notify();
    });
  }

  private address(
    t: Palette,
    p: PaneInfo,
    terminal: string,
    hcName: string | null,
    title: string | null,
  ): NativeElement {
    const shown = hcName ? `${hcName} · ${terminal}` : terminal;
    const rawFont: unknown = settings().font_family;
    const font = typeof rawFont === 'string' && rawFont !== '' ? rawFont : null;
    const el = div()
      .id(`ph-address-${p.pane}`)
      .flex_none()
      .px(4)
      .rounded(4)
      .text_size(11.5)
      .text_color(p.focused ? t.muted : t.dim)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip('Copy for another agent')
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.copy(cx, terminal, p.name || hcName || title);
      })
      // Longer, never shorter: shrinking would also slide close under a second click.
      .child(this.copied ? `copied · ${shown}` : shown);
    return font !== null ? el.font_family(font) : el;
  }

  render(): NativeElement {
    const mine: unknown = props()?.pane;
    const all = panes();
    const p = all.find((x) => x.pane === mine);
    if (!p) return div();
    const { pane } = p;
    const program = programOf(p);
    const base = palette();
    const background = p.program_background;
    const t = background ? programInk(base, background) : base;
    // A program that sets no title leaves the terminal's address ("t16"): that isn't a name.
    const title = p.title && p.title !== p.terminal && !/^t\d+$/.test(p.title) ? p.title : null;
    const name =
      p.name ||
      ((program?.agent || program?.shell) && program.name) ||
      title ||
      program?.name ||
      'terminal';
    const pic = icon(program, 14, p.focused ? t.foreground : t.dim);
    const st = p.status;
    // The address other agents and `hc` use for this terminal ("t7", "machine/t7").
    const { terminal } = p;
    const hcName = terminal ? hcNameOf(terminal) : null;
    return (
      h_flex()
        .id(`pane-head-${pane}`)
        .size_full()
        .px(14)
        .gap(8)
        .items_center()
        .when(!background, (el) => el.bg(t.background))
        .text_size(12.5)
        .on_hover((hovered, cx) => {
          this.hovered = hovered;
          if (!hovered) this.copied = false;
          cx.notify();
        })
        .on_click(() => run('pane.focus', { pane }))
        .children(
          pic
            ? [
                div()
                  .flex_none()
                  .opacity(p.focused || background ? 1 : 0.6)
                  .child(pic),
              ]
            : [],
        )
        .child(
          div()
            .flex_none()
            .truncate()
            .max_w(260)
            .font_medium()
            .text_color(p.focused ? t.foreground : t.muted)
            .child(name),
        )
        .when(p.zoomed, (el) =>
          el.child(
            h_flex()
              .id(`ph-zoomed-${pane}`)
              .flex_none()
              .h(20)
              .px(7)
              .gap(5)
              .items_center()
              .rounded(6)
              .bg(`${t.accent}24`)
              .text_size(11)
              .font_medium()
              .text_color(t.accent)
              .cursor_pointer()
              .hover((s) => s.bg(`${t.accent}38`))
              .tooltip('Show all panes')
              .on_click((_e, cx) => {
                cx.stop_propagation();
                run('pane.zoom', { pane });
              })
              .child(svg('mods/pane/unzoom.svg').size(12))
              .child(`Zoomed · ${all.filter((o) => o.tab === p.tab).length} panes`),
          ),
        )
        .child(
          div()
            .flex_1()
            .truncate()
            .text_color(t.dim)
            .child(p.branch ? `${folder(p.cwd)} · ${p.branch}` : folder(p.cwd)),
        )
        .when(st === 'working', (el) =>
          el.child(
            svg('mods/workspace-chrome/spinner.svg')
              .size(12)
              .flex_none()
              .text_color(t.working)
              .spin(900),
          ),
        )
        .when(st === 'blocked', (el) =>
          el.child(
            div()
              .flex_none()
              .px(6)
              .h(18)
              .flex()
              .items_center()
              .rounded(5)
              .bg(`${t.blocked}26`)
              .text_size(10.5)
              .font_semibold()
              .text_color(t.blocked)
              .child('Needs you'),
          ),
        )
        .when(st === 'done', (el) => el.child(div().size(7).flex_none().rounded(4).bg(t.done)))
        .when(this.hovered, (el) =>
          el
            .child(
              this.button(t, `ph-r-${pane}`, 'split-right', 'pane.split', {
                direction: 'right',
                pane,
              }),
            )
            .child(
              this.button(t, `ph-d-${pane}`, 'split-down', 'pane.split', {
                direction: 'down',
                pane,
              }),
            )
            .child(
              this.button(t, `ph-z-${pane}`, p.zoomed ? 'unzoom' : 'zoom', 'pane.zoom', { pane }),
            )
            .child(this.button(t, `ph-x-${pane}`, 'close', 'pane.close', { pane })),
        )
        // Last, so it stays put: anywhere else the buttons would push it aside on hover and leave
        // close under the pointer.
        .children(terminal ? [this.address(t, p, terminal, hcName, title)] : [])
    );
  }
}
