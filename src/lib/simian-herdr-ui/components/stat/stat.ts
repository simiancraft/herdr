/**
 * Headless `stat` primitive and GPUI adapter renderer.
 *
 * Shows one large number with its unit, an optional comparison with what was
 * expected, and a quiet note below. The comparison says in words, and with a
 * mark beside them, whether it is better or worse; its color only repeats that.
 * A number that is not known is replaced by a sentence, never by zero.
 */

import { div, type NativeElement } from 'gpui-kit';
import {
  type KitRenderContext,
  mountPrimitive,
  type RenderPartOptions,
  renderPart,
  resolveRenderEnvironment,
} from '../../adapter/render-part.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveBaseOptions,
} from '../../define-primitive.ts';
import type { KitTone } from '../../skins/contract.ts';
import { formatChartNumber } from '../chart-parts.ts';

export type StatTone = 'better' | 'worse' | 'neutral';

export interface StatComparison {
  /** Says the difference in words, such as `8 more than usual`. */
  readonly text: string;
  readonly tone: StatTone;
}

export interface StatOptions extends PrimitiveBaseOptions {
  /** Says what is counted, for assistive technology; the caller draws its own heading. */
  readonly label: string;
  /** `null` while the number is not known. */
  readonly value: number | null;
  /** The sentence shown in place of a number that is not known. */
  readonly missingLabel: string;
  readonly unit?: string | undefined;
  readonly comparison?: StatComparison | undefined;
  readonly note?: string | undefined;
  readonly formatValue?: ((value: number) => string) | undefined;
}

export interface StatRenderOptions extends StatOptions {
  readonly id: string;
  readonly instance?: StatPrimitiveInstance | undefined;
}

interface StatStoreState {
  readonly missing: boolean;
  readonly valueText: string;
  readonly name: string;
  readonly hasUnit: boolean;
  readonly hasNote: boolean;
  readonly tone: StatTone | null;
}

interface ToneLook {
  readonly tone: KitTone;
  /** A mark that differs in shape, so that the tone reads without its color. */
  readonly mark: string;
  /** The word added for assistive technology, which reads no mark. */
  readonly word: string;
}

const TONES: Readonly<Record<StatTone, ToneLook>> = {
  better: { tone: 'success', mark: '✓', word: 'better' },
  worse: { tone: 'warning', mark: '!', word: 'worse' },
  neutral: { tone: 'neutral', mark: '', word: '' },
};

export const statPrimitive = definePrimitive({
  name: 'stat',
  controlled: [],
  options: {
    label: 'string',
    value: 'value',
    missingLabel: 'string',
    unit: 'string',
    comparison: 'value',
    note: 'string',
    formatValue: 'callback',
  },
  state: buildStatState,
  sync: buildStatState,
  api: (context) => ({
    isMissing: () => context.store.get().missing,
    describe: () => context.store.get().name,
  }),
  slots: (slot) => {
    const part = slot<BaseSlotProps, Record<string, never>>;
    return {
      root: part({
        role: 'group',
        attrs: (s) => ({
          'aria-label': s.name,
          ...(s.missing ? { 'data-missing': '' } : {}),
        }),
      }),
      headline: part({}),
      valueGroup: part({ present: (s) => !s.missing }),
      value: part({ present: (s) => !s.missing }),
      unit: part({ present: (s) => !s.missing && s.hasUnit }),
      comparison: part({
        present: (s) => !s.missing && s.tone !== null,
        attrs: (s) => ({ 'data-tone': s.tone ?? '' }),
      }),
      mark: part({
        role: 'presentation',
        present: (s) => s.tone !== null && TONES[s.tone].mark !== '',
        attrs: () => ({ 'aria-hidden': 'true' }),
      }),
      note: part({ present: (s) => s.hasNote }),
      missing: part({ role: 'status', present: (s) => s.missing }),
    };
  },
});

export type StatPrimitiveInstance = ReturnType<typeof statPrimitive.create>;

/** Renders one large number with its unit, comparison, and note. */
export function renderStat(
  context: KitRenderContext | undefined,
  options: StatRenderOptions,
): NativeElement {
  const env = resolveRenderEnvironment(context);
  const { instance: explicitInstance, ...primitiveOptions } = options;
  const instance = mountPrimitive(statPrimitive, primitiveOptions, env, explicitInstance);
  const { valueText } = instance.getState();
  const { comparison } = options;
  const look = TONES[comparison?.tone ?? 'neutral'];
  const part = (
    name: Parameters<typeof instance.part>[0],
    extra: Omit<RenderPartOptions, 'instance' | 'part' | 'context'>,
  ): NativeElement | null => renderPart({ instance, context, part: instance.part(name), ...extra });

  const headline = part('headline', {
    container: 'row',
    children: [
      part('valueGroup', {
        container: 'row',
        children: [
          part('value', { children: [valueText] }),
          part('unit', { children: [options.unit] }),
        ],
      }),
      part('missing', { children: [options.missingLabel] }),
      part('comparison', {
        container: 'row',
        tone: look.tone,
        children: [part('mark', { tone: look.tone, children: [look.mark] }), comparison?.text],
      }),
    ],
  });
  return (
    part('root', {
      container: 'column',
      children: [headline?.flex_wrap() ?? null, part('note', { children: [options.note] })],
    }) ?? div().id(options.id)
  );
}

function buildStatState(options: StatOptions): StatStoreState {
  const { label, value, comparison } = options;
  const unit = options.unit ?? '';
  const note = options.note ?? '';
  const missing = value === null || !Number.isFinite(value);
  const valueText = missing ? '' : (options.formatValue ?? formatChartNumber)(value);
  const word = comparison === undefined ? '' : TONES[comparison.tone].word;
  const compared = missing ? [] : [comparison?.text, word];
  const sentence = options.missingLabel.replace(/\.$/, '');
  const said = [missing ? sentence : `${valueText} ${unit}`.trim(), ...compared, note];
  return {
    missing,
    valueText,
    name: `${label}: ${said.filter((text) => text !== undefined && text !== '').join(', ')}`,
    hasUnit: unit !== '',
    hasNote: note !== '',
    tone: comparison?.tone ?? null,
  };
}
