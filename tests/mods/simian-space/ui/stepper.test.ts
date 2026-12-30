/**
 * Unit tests for `ui/stepper.ts` (`numericStepper`).
 */

import { describe, expect, test } from 'bun:test';
import {
  collectText,
  findById,
  importMod,
  installKitStandin,
  lastCallArg,
  measureRender,
  type RecordedNode,
} from '../kit-standin.ts';

await installKitStandin();

interface ChainableNode extends RecordedNode {
  id(name: string): ChainableNode;
  on_click(fn: () => void): ChainableNode;
  child(c: unknown): ChainableNode;
}

const { div } = (await import('gpui-kit' as string)) as { div: () => ChainableNode };
const { CONTROL, OPACITY, TEXT_SIZE, uiTokens } = await importMod<{
  CONTROL: Record<string, number>;
  OPACITY: Record<string, number>;
  TEXT_SIZE: Record<string, number>;
  uiTokens: () => Record<string, string>;
}>('ui/tokens.ts');
const { numericStepper } = await importMod<{
  numericStepper: (t: Record<string, string>, options: Record<string, unknown>) => RecordedNode;
}>('ui/stepper.ts');

function dispatchBubblingClick(ancestorsAndTarget: readonly RecordedNode[]): {
  stopped: boolean;
} {
  let stopped = false;
  const cx = {
    stop_propagation: () => {
      stopped = true;
    },
  };
  for (let i = ancestorsAndTarget.length - 1; i >= 0; i -= 1) {
    const node = ancestorsAndTarget[i];
    if (node?.onClick !== null && node?.onClick !== undefined) {
      node.onClick({}, cx);
    }
    if (stopped) break;
  }
  return { stopped };
}

describe('ui/stepper primitive', () => {
  test('renders decrement button, value readout, and increment button across sizes and tones', () => {
    const t = uiTokens();
    const smNeutral = measureRender(() =>
      numericStepper(t, {
        id: 'stp-sm',
        decId: 'stp-dec',
        incId: 'stp-inc',
        valueId: 'stp-val',
        valueLabel: '#42',
        decrementLabel: '-1',
        incrementLabel: '+1',
        size: 'sm',
        tone: 'neutral',
        tooltip: 'Seed stepper',
        decrementTooltip: 'Previous seed',
        incrementTooltip: 'Next seed',
        onDecrement: () => {},
        onIncrement: () => {},
      }),
    ).result;

    expect(smNeutral.idName).toBe('stp-sm');
    expect(smNeutral.tooltipText).toBe('Seed stepper');
    expect(collectText(smNeutral)).toEqual(['-1', '#42', '+1']);

    const decBtn = findById(smNeutral, 'stp-dec') as RecordedNode;
    const valNode = findById(smNeutral, 'stp-val') as RecordedNode;
    const incBtn = findById(smNeutral, 'stp-inc') as RecordedNode;
    expect(lastCallArg(decBtn, 'h')).toBe(CONTROL.buttonSmH);
    expect(lastCallArg(decBtn, 'text_size')).toBe(TEXT_SIZE.compact);
    expect(lastCallArg(decBtn, 'bg')).toBe(t.panelBg);
    expect(lastCallArg(decBtn, 'border_color')).toBe(t.hairline);
    expect(decBtn.tooltipText).toBe('Previous seed');
    expect(incBtn.tooltipText).toBe('Next seed');
    expect(lastCallArg(valNode, 'text_color')).toBe(t.text);

    const mdCyan = measureRender(() =>
      numericStepper(t, {
        decId: 'md-dec',
        incId: 'md-inc',
        valueId: 'md-val',
        valueLabel: '6',
        size: 'md',
        tone: 'cyan',
        onDecrement: () => {},
        onIncrement: () => {},
      }),
    ).result;

    expect(collectText(mdCyan)).toEqual(['-', '6', '+']);
    const mdDec = findById(mdCyan, 'md-dec') as RecordedNode;
    const mdVal = findById(mdCyan, 'md-val') as RecordedNode;
    expect(lastCallArg(mdDec, 'h')).toBe(CONTROL.actionButtonH);
    expect(lastCallArg(mdDec, 'text_size')).toBe(TEXT_SIZE.body);
    expect(lastCallArg(mdDec, 'bg')).toBe(t.cyanFill);
    expect(lastCallArg(mdDec, 'border_color')).toBe(t.cyan);
    expect(lastCallArg(mdDec, 'text_color')).toBe(t.cyan);
    expect(lastCallArg(mdVal, 'text_color')).toBe(t.cyan);
  });

  test('disables individual bounds or entire stepper cleanly without click handlers', () => {
    const t = uiTokens();
    let decCalls = 0;
    let incCalls = 0;

    const atMin = measureRender(() =>
      numericStepper(t, {
        decId: 'min-dec',
        incId: 'min-inc',
        valueLabel: '0',
        canDecrement: false,
        canIncrement: true,
        onDecrement: () => {
          decCalls += 1;
        },
        onIncrement: () => {
          incCalls += 1;
        },
      }),
    ).result;

    const minDec = findById(atMin, 'min-dec') as RecordedNode;
    const minInc = findById(atMin, 'min-inc') as RecordedNode;
    expect(minDec.onClick).toBeNull();
    expect(minDec.calls.some((c) => c.method === 'cursor_pointer')).toBe(false);
    expect(lastCallArg(minDec, 'opacity')).toBe(OPACITY.disabled);
    expect(minInc.onClick).not.toBeNull();
    minInc.onClick?.({}, { stop_propagation: () => {} });
    expect(decCalls).toBe(0);
    expect(incCalls).toBe(1);

    const disabledAll = measureRender(() =>
      numericStepper(t, {
        decId: 'dis-dec',
        incId: 'dis-inc',
        valueId: 'dis-val',
        valueLabel: '#1',
        disabled: true,
        onDecrement: () => {
          decCalls += 1;
        },
        onIncrement: () => {
          incCalls += 1;
        },
      }),
    ).result;

    expect(findById(disabledAll, 'dis-dec')?.onClick).toBeNull();
    expect(findById(disabledAll, 'dis-inc')?.onClick).toBeNull();
    expect(lastCallArg(findById(disabledAll, 'dis-val') as RecordedNode, 'text_color')).toBe(
      t.textDim,
    );
  });

  test('attaches keyboard-focus-mark to focusedTarget and adds zero elements when unfocused', () => {
    const t = uiTokens();
    const unfocused = measureRender(() =>
      numericStepper(t, {
        decId: 'f-dec',
        incId: 'f-inc',
        valueLabel: '#7',
        focusedTarget: null,
        onDecrement: () => {},
        onIncrement: () => {},
      }),
    );
    const focusedDec = measureRender(() =>
      numericStepper(t, {
        decId: 'f-dec',
        incId: 'f-inc',
        valueLabel: '#7',
        focusedTarget: 'decrement',
        onDecrement: () => {},
        onIncrement: () => {},
      }),
    );
    const focusedInc = measureRender(() =>
      numericStepper(t, {
        decId: 'f-dec',
        incId: 'f-inc',
        valueLabel: '#7',
        focusedTarget: 'increment',
        onDecrement: () => {},
        onIncrement: () => {},
      }),
    );

    expect(findById(unfocused.result, 'keyboard-focus-mark')).toBeNull();
    expect(
      findById(findById(focusedDec.result, 'f-dec') as RecordedNode, 'keyboard-focus-mark'),
    ).not.toBeNull();
    expect(
      findById(findById(focusedDec.result, 'f-inc') as RecordedNode, 'keyboard-focus-mark'),
    ).toBeNull();
    expect(
      findById(findById(focusedInc.result, 'f-inc') as RecordedNode, 'keyboard-focus-mark'),
    ).not.toBeNull();
    expect(focusedDec.elements).toBeGreaterThan(unfocused.elements);
  });

  test('stops click propagation so clicking decrement or increment never fires parent onClick', () => {
    const t = uiTokens();
    let parentClicks = 0;
    let decClicks = 0;
    let incClicks = 0;

    const { result } = measureRender(() => {
      const stepper = numericStepper(t, {
        id: 'nested-stepper',
        decId: 'nested-dec',
        incId: 'nested-inc',
        valueLabel: '#42',
        onDecrement: () => {
          decClicks += 1;
        },
        onIncrement: () => {
          incClicks += 1;
        },
      });
      const parent = div()
        .id('outer-panel')
        .on_click(() => {
          parentClicks += 1;
        })
        .child(stepper) as unknown as RecordedNode;
      return { parent, stepper };
    });

    const decBtn = findById(result.stepper, 'nested-dec') as RecordedNode;
    const incBtn = findById(result.stepper, 'nested-inc') as RecordedNode;

    expect(dispatchBubblingClick([result.parent, result.stepper, decBtn]).stopped).toBe(true);
    expect(dispatchBubblingClick([result.parent, result.stepper, incBtn]).stopped).toBe(true);
    expect(decClicks).toBe(1);
    expect(incClicks).toBe(1);
    expect(parentClicks).toBe(0);
  });
});
