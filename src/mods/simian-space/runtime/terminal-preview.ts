import { h_flex, v_flex } from 'gpui-base';
import { type Context, div, type NativeElement, type Task } from 'gpui-kit';
import { isWindowVisible } from '../io/herdr.ts';
import { terminalTail } from '../io/terminal-preview.ts';
import { ICONS } from '../model/assets.ts';
import type { Body } from '../model/types.ts';
import { dialog } from '../ui/dialog.ts';
import { CONTROL, HEADING_FONT, SPACE, TEXT_SIZE, type UiTokens } from '../ui/tokens.ts';

const LINE = 18;
const HEADER = 48;
const POLL_MS = 650;

interface Preview {
  address: string;
  label: string;
  text: string | null;
}

/** A local, read-only surface. Only the explicitly opened preview samples terminal output. */
export class TerminalPreview {
  private preview: Preview | null = null;
  private poll: Task | null = null;
  private readonly read: (address: string) => string | null;

  constructor(read: (address: string) => string | null = terminalTail) {
    this.read = read;
  }

  isOpen() {
    return this.preview !== null;
  }

  open(body: Body, cx: Context) {
    this.close();
    const preview = { address: body.address, label: body.label, text: this.read(body.address) };
    this.preview = preview;
    if (preview.text !== null) {
      this.poll = cx.timer.every(POLL_MS, (tick) => {
        if (this.preview !== preview || !isWindowVisible()) return;
        const next = this.read(preview.address);
        if (next === preview.text) return;
        preview.text = next;
        if (next === null) {
          this.poll?.cancel();
          this.poll = null;
        }
        tick.notify();
      });
    }
    cx.notify();
  }

  close(): void {
    this.preview = null;
    this.poll?.cancel();
    this.poll = null;
  }

  handleEscape(cx: Context): boolean {
    if (!this.preview) return false;
    this.close();
    cx.stop_propagation();
    cx.notify();
    return true;
  }

  render(t: UiTokens, width: number, height: number): NativeElement | null {
    const preview = this.preview;
    if (!preview) return null;
    const panelWidth = Math.max(1, Math.min(1120, width - 2 * SPACE.s16));
    const maxBodyHeight = Math.max(LINE, height - CONTROL.dialogTitleH - SPACE.s16 * 3);
    const rows = Math.max(1, Math.min(42, Math.floor((maxBodyHeight - HEADER - SPACE.s24) / LINE)));
    const unavailable = preview.text === null;
    const text = unavailable
      ? 'Terminal view unavailable. Open its tab and try again.'
      : preview.text || 'No output yet';
    const lines = text.split('\n').slice(-rows);
    const header = h_flex()
      .w_full()
      .items_center()
      .gap(SPACE.s8)
      .h(HEADER)
      .px(SPACE.s12)
      .text_size(TEXT_SIZE.body)
      .text_color(t.textMuted)
      .child(
        div()
          .min_w(SPACE.s0)
          .flex_1()
          .truncate()
          .child(
            preview.label === preview.address
              ? preview.address
              : `${preview.label} · ${preview.address}`,
          ),
      )
      .child(div().flex_none().text_color(t.cyanMuted).child('Read only'));
    const output = div()
      .id('preview-output')
      .w_full()
      .overflow_x_scrollbar()
      .bg(t.canvasBg)
      .font_family(HEADING_FONT)
      .text_size(TEXT_SIZE.lead)
      .text_color(unavailable ? t.textMuted : t.text)
      .px(SPACE.s12)
      .py(SPACE.s10)
      .h(lines.length * LINE + SPACE.s24)
      .child(
        v_flex()
          .items_start()
          .flex_none()
          .children(
            lines.map((line) =>
              div()
                .h(LINE)
                .whitespace_nowrap()
                .child(line || ' '),
            ),
          ),
      );
    return dialog(t, {
      id: 'terminal-preview',
      title: 'Terminal preview',
      closeId: 'terminal-preview-close',
      closeIcon: ICONS.close,
      closeLabel: 'Close preview (Esc)',
      width: panelWidth,
      maxBodyHeight,
      bodyZone: v_flex().w_full().child(header).child(output),
      onClose: (cx) => {
        this.close();
        cx.notify();
      },
    });
  }
}
