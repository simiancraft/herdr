import { describe, expect, test } from 'bun:test';
import type { InspectableNode } from '../../../../src/lib/simian-herdr-ui/testing/tree.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { renderButton } = await import(
  '../../../../src/lib/simian-herdr-ui/components/button/button.ts'
);
const { renderAccordion } = await import(
  '../../../../src/lib/simian-herdr-ui/components/accordion/accordion.ts'
);
const { renderCollapsible } = await import(
  '../../../../src/lib/simian-herdr-ui/components/collapsible/collapsible.ts'
);
const { attrOfNode, findNodeById, readLastCallArg } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/tree.ts'
);

describe('disclosure slides', () => {
  for (const kind of ['accordion', 'collapsible']) {
    const mount = (reducedMotion = false) =>
      mountKit(
        (ctx) => {
          const item = { value: 'a', title: 'More', content: 'Panel' };
          return kind === 'accordion'
            ? renderAccordion(ctx, { id: 'example', items: [item] })
            : renderCollapsible(ctx, { id: 'example', ...item });
        },
        { reducedMotion },
      );
    const suffix = kind === 'accordion' ? '-a' : '';
    const trigger = `example-trigger${suffix}`;
    const panel = `example-panel${suffix}`;
    const slide = `${panel}-slide`;

    test(`${kind} measures, resizes, reverses, and unmounts only at zero height`, () => {
      const view = mount();
      const node = (id: string) => {
        const found = findNodeById(view.root(), id);
        if (!found) throw new Error(`Missing ${id}`);
        return found;
      };
      try {
        expect(readLastCallArg(node(slide), 'h')).toBe(0);
        view.click(trigger);
        expect(reportHeight(node(panel), 71)).toBe(1);
        view.rerender();
        expect(readLastCallArg(node(slide), 'h')).toBe(71);
        expect(readLastCallArg(node(slide), 'transition')).toBe('height');
        expect(reportHeight(node(panel), 71)).toBe(0);
        expect(reportHeight(node(panel), 119)).toBe(1);
        view.rerender();
        expect(readLastCallArg(node(slide), 'h')).toBe(119);
        view.click(trigger);
        const exit = node(slide);
        expect(readLastCallArg(exit, 'h')).toBe(0);
        expect(readLastCallArg(exit, 'transition')).toBe('height');
        expect(attrOfNode(node(trigger), 'aria-expanded')).toBe('false');
        expect(attrOfNode(node(panel), 'aria-hidden')).toBe('true');
        expect(reportHeight(exit, 35)).toBe(0);
        view.click(trigger);
        expect(reportHeight(exit, 0)).toBe(0);
        expect(readLastCallArg(node(slide), 'h')).toBe(119);
        view.click(trigger);
        expect(reportHeight(node(slide), 0)).toBe(1);
        view.rerender();
        expect(findNodeById(view.root(), panel)).toBeNull();
        view.click(trigger);
        expect(readLastCallArg(node(slide), 'h')).toBe(119);
      } finally {
        view.dispose();
      }
    });
    test(`${kind} removes nested controls immediately during exit`, () => {
      const view = mountKit((ctx) => {
        const item = {
          value: 'a',
          title: 'More',
          contentZone: renderButton(ctx, { id: 'nested', label: 'Edit' }),
        };
        return kind === 'accordion'
          ? renderAccordion(ctx, { id: 'example', items: [item] })
          : renderCollapsible(ctx, { id: 'example', ...item });
      });
      try {
        view.click(trigger);
        const body = findNodeById(view.root(), panel);
        if (!body) throw new Error('Missing panel');
        expect(findNodeById(body, 'nested')).not.toBeNull();
        reportHeight(body, 70);
        view.rerender();
        view.click(trigger);
        expect(findNodeById(view.root(), panel)).not.toBeNull();
        expect(findNodeById(view.root(), 'nested')).toBeNull();
      } finally {
        view.dispose();
      }
    });
    test(`${kind} bypasses measurement and exit retention with reduced motion`, () => {
      const view = mount(true);
      try {
        view.click(trigger);
        expect(findNodeById(view.root(), panel)).not.toBeNull();
        expect(findNodeById(view.root(), slide)).toBeNull();
        view.click(trigger);
        expect(findNodeById(view.root(), panel)).toBeNull();
      } finally {
        view.dispose();
      }
    });
  }
});

function reportHeight(node: InspectableNode, height: number) {
  const handler = 'onSizeChange' in node ? node.onSizeChange : undefined;
  if (typeof handler !== 'function') throw new Error('Missing size observer');
  let notifications = 0;
  handler(
    { width: 200, height },
    {
      notify: () => {
        notifications++;
      },
    },
  );
  return notifications;
}
