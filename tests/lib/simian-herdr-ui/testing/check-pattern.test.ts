import { describe, expect, test } from 'bun:test';
import type { NativeElement } from 'gpui-kit';
import { createRovingFocus } from '../../../../src/lib/simian-herdr-ui/behaviors/roving-focus.ts';
import {
  type BaseSlotProps,
  definePrimitive,
  type PrimitiveInstance,
} from '../../../../src/lib/simian-herdr-ui/define-primitive.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { v_flex } = await import('gpui-base');
const { div } = await import('gpui-kit');
const { renderPart } = await import('../../../../src/lib/simian-herdr-ui/adapter/render-part.ts');
const { renderAccordion } = await import(
  '../../../../src/lib/simian-herdr-ui/components/accordion/accordion.ts'
);
const { renderSwitch } = await import(
  '../../../../src/lib/simian-herdr-ui/components/switch/switch.ts'
);
const { checkPattern } = await import(
  '../../../../src/lib/simian-herdr-ui/testing/check-pattern.ts'
);

interface KeyedItemProps extends BaseSlotProps {
  readonly value: string;
}

const checkboxDemo = definePrimitive({
  name: 'demo-checkbox',
  state: () => ({ checked: 'indeterminate' as boolean | 'indeterminate' }),
  api: (ctx) => ({
    cycle: () => {
      const cur = ctx.store.get().checked;
      ctx.store.set({ checked: cur === 'indeterminate' ? true : !cur });
    },
  }),
  slots: (slot) => ({
    root: slot({
      role: 'checkbox',
      focus: 'tab-stop',
      attrs: (s) => ({
        'aria-label': 'Accept terms',
        'aria-checked': s.checked === 'indeterminate' ? 'mixed' : s.checked ? 'true' : 'false',
      }),
      press: ({ api }) => api.cycle(),
    }),
  }),
});

const disclosureDemo = definePrimitive({
  name: 'demo-disclosure',
  state: () => ({ open: false }),
  api: (ctx) => ({
    toggle: () => ctx.store.set({ open: !ctx.store.get().open }),
  }),
  slots: (slot) => ({
    trigger: slot({
      role: 'button',
      focus: 'tab-stop',
      attrs: (s) => ({
        'aria-label': 'Details',
        'aria-expanded': s.open ? 'true' : 'false',
      }),
      press: ({ api }) => api.toggle(),
    }),
  }),
});

const sliderDemo = definePrimitive({
  name: 'demo-slider',
  state: () => ({ value: 40, min: 0, max: 100 }),
  api: (ctx) => ({
    set: (v: number) => {
      const { min, max } = ctx.store.get();
      ctx.store.set({ value: Math.max(min, Math.min(max, v)) });
    },
  }),
  slots: (slot) => ({
    thumb: slot({
      role: 'slider',
      focus: 'tab-stop',
      keys: ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'],
      attrs: (s) => ({
        'aria-label': 'Volume',
        'aria-valuenow': String(s.value),
        'aria-valuemin': String(s.min),
        'aria-valuemax': String(s.max),
      }),
      on: {
        keyDown: (ev, { state, api }) => {
          if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') {
            ev.stopPropagation();
            api.set(state.value + 10);
          } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') {
            ev.stopPropagation();
            api.set(state.value - 10);
          } else if (ev.key === 'End') {
            ev.stopPropagation();
            api.set(state.max);
          } else if (ev.key === 'Home') {
            ev.stopPropagation();
            api.set(state.min);
          }
        },
      },
    }),
  }),
});

const tabsDemo = definePrimitive({
  name: 'demo-tabs',
  state: () => ({ value: 'a', focusedKey: null as string | null }),
  api: (ctx) => {
    const roving = createRovingFocus(ctx, {
      slot: 'tab',
      stateKey: 'focusedKey',
      orientation: () => 'horizontal',
      preferred: (i) => i.key === ctx.store.get().value,
    });
    return {
      roving,
      select: (k: string) => ctx.store.set({ value: k }),
    };
  },
  slots: (slot) => ({
    list: slot({
      role: 'tablist',
      keys: { none: 'Roving tab items handle arrow keys' },
      attrs: () => ({ 'aria-label': 'Sections' }),
    }),
    tab: slot<KeyedItemProps>({
      role: 'tab',
      focus: 'roving',
      props: { value: 'string' },
      keys: ['ArrowLeft', 'ArrowRight', 'Home', 'End'],
      on: {
        keyDown: (ev, { key, api }) => {
          api.roving.handleKeyDown(key, ev);
        },
      },
      attrs: (s, { id, key, api }) => ({
        id: `${id}-tab-${key}`,
        tabindex: String(api.roving.tabIndexFor(s, key)),
        'aria-selected': s.value === key ? 'true' : 'false',
        ...(s.value === key ? { 'aria-controls': `${id}-panel-${key}` } : {}),
      }),
      press: ({ key, api }) => api.select(key),
    }),
    panel: slot<KeyedItemProps>({
      role: 'tabpanel',
      props: { value: 'string' },
      present: (s, { key }) => s.value === key,
      attrs: (_s, { id, key }) => ({
        id: `${id}-panel-${key}`,
        'aria-labelledby': `${id}-tab-${key}`,
      }),
    }),
  }),
});

const listboxDemo = definePrimitive({
  name: 'demo-listbox',
  state: () => ({ selected: 'opt1', focusedKey: null as string | null }),
  api: (ctx) => {
    const roving = createRovingFocus(ctx, {
      slot: 'option',
      stateKey: 'focusedKey',
      orientation: () => 'vertical',
      preferred: (i) => i.key === ctx.store.get().selected,
    });
    return {
      roving,
      choose: (k: string) => ctx.store.set({ selected: k }),
    };
  },
  slots: (slot) => ({
    root: slot({
      role: 'listbox',
      keys: { none: 'Options handle roving keys' },
      attrs: () => ({ 'aria-label': 'Languages' }),
    }),
    option: slot<KeyedItemProps>({
      role: 'option',
      focus: 'roving',
      props: { value: 'string' },
      keys: ['ArrowUp', 'ArrowDown', 'Home', 'End'],
      on: {
        keyDown: (ev, { key, api }) => {
          api.roving.handleKeyDown(key, ev);
        },
      },
      attrs: (s, { key, api }) => ({
        tabindex: String(api.roving.tabIndexFor(s, key)),
        'aria-selected': s.selected === key ? 'true' : 'false',
      }),
      press: ({ key, api }) => api.choose(key),
    }),
  }),
});

const menuDemo = definePrimitive({
  name: 'demo-menu',
  state: () => ({ checked: false, focusedKey: null as string | null }),
  api: (ctx) => {
    const roving = createRovingFocus(ctx, {
      slot: 'item',
      stateKey: 'focusedKey',
      orientation: () => 'vertical',
    });
    return {
      roving,
      toggleCheck: () => ctx.store.set({ checked: !ctx.store.get().checked }),
    };
  },
  slots: (slot) => ({
    root: slot({
      role: 'menu',
      keys: { none: 'Menu items handle roving keys' },
      attrs: () => ({ 'aria-label': 'Actions' }),
    }),
    item: slot<KeyedItemProps>({
      role: 'menuitemcheckbox',
      focus: 'roving',
      props: { value: 'string' },
      keys: ['ArrowUp', 'ArrowDown', 'Home', 'End'],
      on: {
        keyDown: (ev, { key, api }) => {
          api.roving.handleKeyDown(key, ev);
        },
      },
      attrs: (s, { key, api }) => ({
        tabindex: String(api.roving.tabIndexFor(s, key)),
        'aria-checked': s.checked ? 'true' : 'false',
      }),
      press: ({ api }) => api.toggleCheck(),
    }),
  }),
});

const treeDemo = definePrimitive({
  name: 'demo-tree',
  state: () => ({ expanded: false, focusedKey: null as string | null }),
  api: (ctx) => {
    const roving = createRovingFocus(ctx, {
      slot: 'item',
      stateKey: 'focusedKey',
      orientation: () => 'vertical',
    });
    return {
      roving,
      setExpanded: (exp: boolean) => ctx.store.set({ expanded: exp }),
    };
  },
  slots: (slot) => ({
    root: slot({
      role: 'tree',
      keys: { none: 'Tree items handle arrow keys' },
      attrs: () => ({ 'aria-label': 'Files' }),
    }),
    item: slot<KeyedItemProps & { branch?: boolean }>({
      role: 'treeitem',
      focus: 'roving',
      props: { value: 'string', branch: 'boolean' },
      keys: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'],
      on: {
        keyDown: (ev, { key, props, state, api }) => {
          if (props.branch && ev.key === 'ArrowRight' && !state.expanded) {
            ev.stopPropagation();
            api.setExpanded(true);
            return;
          }
          if (props.branch && ev.key === 'ArrowLeft' && state.expanded) {
            ev.stopPropagation();
            api.setExpanded(false);
            return;
          }
          api.roving.handleKeyDown(key, ev);
        },
      },
      attrs: (s, { key, props, api }) => ({
        tabindex: String(api.roving.tabIndexFor(s, key)),
        ...(props.branch ? { 'aria-expanded': s.expanded ? 'true' : 'false' } : {}),
      }),
      press: ({ props, state, api }) => {
        if (props.branch) api.setExpanded(!state.expanded);
      },
    }),
  }),
});

const dialogDemo = definePrimitive({
  name: 'demo-dialog',
  state: () => ({ open: true }),
  api: (ctx) => ({
    close: () => ctx.store.set({ open: false }),
  }),
  slots: (slot) => ({
    root: slot({
      role: 'dialog',
      present: (s) => s.open,
      keys: ['Escape'],
      on: {
        keyDown: (ev, { api }) => {
          if (ev.key === 'Escape') {
            ev.stopPropagation();
            api.close();
          }
        },
      },
      attrs: (_s, { id }) => ({
        'aria-modal': 'true',
        'aria-labelledby': `${id}-title`,
      }),
    }),
    title: slot({
      attrs: (_s, { id }) => ({ id: `${id}-title` }),
    }),
    closeBtn: slot({
      role: 'button',
      focus: 'tab-stop',
      press: ({ api }) => api.close(),
    }),
  }),
});

describe('testing/checkPattern across all 10 WAI-ARIA patterns', () => {
  test('passes valid switch, checkbox, disclosure, accordion, and slider widgets', () => {
    const swView = mountKit((ctx) => renderSwitch(ctx, { id: 'p-sw', label: 'Power' }));
    checkPattern(swView, 'switch');
    swView.dispose();

    const cbView = mountKit((ctx) => {
      const inst = ctx.host
        ? ctx.host.use(checkboxDemo, { id: 'p-cb' })
        : checkboxDemo({ id: 'p-cb' });
      inst.beginRenderPass();
      return renderPart({
        instance: inst as unknown as PrimitiveInstance,
        part: inst.part('root'),
        context: ctx,
      });
    });
    checkPattern(cbView, 'checkbox');
    cbView.dispose();

    const discView = mountKit((ctx) => {
      const inst = ctx.host
        ? ctx.host.use(disclosureDemo, { id: 'p-disc' })
        : disclosureDemo({ id: 'p-disc' });
      inst.beginRenderPass();
      return renderPart({
        instance: inst as unknown as PrimitiveInstance,
        part: inst.part('trigger'),
        context: ctx,
      });
    });
    checkPattern(discView, 'disclosure');
    discView.dispose();

    const accView = mountKit((ctx) =>
      renderAccordion(ctx, {
        id: 'p-acc',
        defaultValue: ['one'],
        items: [
          { value: 'one', title: 'One', content: 'Body one' },
          { value: 'two', title: 'Two', content: 'Body two' },
        ],
      }),
    );
    checkPattern(accView, 'accordion');
    accView.dispose();

    const sliderView = mountKit((ctx) => {
      const inst = ctx.host ? ctx.host.use(sliderDemo, { id: 'p-sl' }) : sliderDemo({ id: 'p-sl' });
      inst.beginRenderPass();
      return renderPart({
        instance: inst as unknown as PrimitiveInstance,
        part: inst.part('thumb'),
        context: ctx,
      });
    });
    checkPattern(sliderView, 'slider');
    sliderView.dispose();
  });

  test('passes valid tabs, listbox, menu, tree, and dialog widgets', () => {
    const tabsView = mountKit((ctx) => {
      const inst = ctx.host ? ctx.host.use(tabsDemo, { id: 'p-tabs' }) : tabsDemo({ id: 'p-tabs' });
      inst.beginRenderPass();
      inst.part('tab', { value: 'a' });
      inst.part('tab', { value: 'b' });
      const generic = inst as unknown as PrimitiveInstance;
      const tA = renderPart({
        instance: generic,
        part: inst.part('tab', { value: 'a' }),
        context: ctx,
        children: ['Tab A'],
      });
      const tB = renderPart({
        instance: generic,
        part: inst.part('tab', { value: 'b' }),
        context: ctx,
        children: ['Tab B'],
      });
      const list = renderPart({
        instance: generic,
        part: inst.part('list'),
        context: ctx,
        children: [tA, tB],
      });
      const pA = renderPart({
        instance: generic,
        part: inst.part('panel', { value: 'a' }),
        context: ctx,
        children: ['Panel A'],
      });
      const pB = renderPart({
        instance: generic,
        part: inst.part('panel', { value: 'b' }),
        context: ctx,
        children: ['Panel B'],
      });
      return v_flex().children([list, pA, pB].filter((n): n is NativeElement => n !== null));
    });
    checkPattern(tabsView, 'tabs');
    tabsView.dispose();

    const lbView = mountKit((ctx) => {
      const inst = ctx.host
        ? ctx.host.use(listboxDemo, { id: 'p-lb' })
        : listboxDemo({ id: 'p-lb' });
      inst.beginRenderPass();
      inst.part('option', { value: 'opt1' });
      inst.part('option', { value: 'opt2' });
      const generic = inst as unknown as PrimitiveInstance;
      const o1 = renderPart({
        instance: generic,
        part: inst.part('option', { value: 'opt1' }),
        context: ctx,
        children: ['TypeScript'],
      });
      const o2 = renderPart({
        instance: generic,
        part: inst.part('option', { value: 'opt2' }),
        context: ctx,
        children: ['Rust'],
      });
      return renderPart({
        instance: generic,
        part: inst.part('root'),
        context: ctx,
        children: [o1, o2],
      });
    });
    checkPattern(lbView, 'listbox');
    lbView.dispose();

    const menuView = mountKit((ctx) => {
      const inst = ctx.host ? ctx.host.use(menuDemo, { id: 'p-menu' }) : menuDemo({ id: 'p-menu' });
      inst.beginRenderPass();
      inst.part('item', { value: 'm1' });
      inst.part('item', { value: 'm2' });
      const generic = inst as unknown as PrimitiveInstance;
      const m1 = renderPart({
        instance: generic,
        part: inst.part('item', { value: 'm1' }),
        context: ctx,
        children: ['Wrap lines'],
      });
      const m2 = renderPart({
        instance: generic,
        part: inst.part('item', { value: 'm2' }),
        context: ctx,
        children: ['Show grid'],
      });
      return renderPart({
        instance: generic,
        part: inst.part('root'),
        context: ctx,
        children: [m1, m2],
      });
    });
    checkPattern(menuView, 'menu');
    menuView.dispose();

    const treeView = mountKit((ctx) => {
      const inst = ctx.host ? ctx.host.use(treeDemo, { id: 'p-tree' }) : treeDemo({ id: 'p-tree' });
      inst.beginRenderPass();
      inst.part('item', { value: 'src', branch: true });
      inst.part('item', { value: 'readme' });
      const generic = inst as unknown as PrimitiveInstance;
      const n1 = renderPart({
        instance: generic,
        part: inst.part('item', { value: 'src', branch: true }),
        context: ctx,
        children: ['src'],
      });
      const n2 = renderPart({
        instance: generic,
        part: inst.part('item', { value: 'readme' }),
        context: ctx,
        children: ['README.md'],
      });
      return renderPart({
        instance: generic,
        part: inst.part('root'),
        context: ctx,
        children: [n1, n2],
      });
    });
    checkPattern(treeView, 'tree');
    treeView.dispose();

    const dlgView = mountKit((ctx) => {
      const inst = ctx.host
        ? ctx.host.use(dialogDemo, { id: 'p-dlg' })
        : dialogDemo({ id: 'p-dlg' });
      inst.beginRenderPass();
      const generic = inst as unknown as PrimitiveInstance;
      const title = renderPart({
        instance: generic,
        part: inst.part('title'),
        context: ctx,
        children: ['Confirm Action'],
      });
      const closeBtn = renderPart({
        instance: generic,
        part: inst.part('closeBtn'),
        context: ctx,
        children: ['Close'],
      });
      const dlg = renderPart({
        instance: generic,
        part: inst.part('root'),
        context: ctx,
        children: [title, closeBtn],
      });
      return dlg ?? div().id('dlg-closed');
    });
    checkPattern(dlgView, 'dialog');
    dlgView.dispose();
  });

  test('detects broken patterns (nameless switch, duplicate IDs, missing heading wrapper)', () => {
    const namelessSwitch = mountKit((ctx) => renderSwitch(ctx, { id: 'nameless-sw' }));
    expect(() => checkPattern(namelessSwitch, 'switch')).toThrow(/no accessible name/);
    namelessSwitch.dispose();

    const duplicateTree = mountKit(() =>
      v_flex().child(div().id('dup').role('switch')).child(div().id('dup').role('switch')),
    );
    expect(() => checkPattern(duplicateTree, 'switch')).toThrow(/duplicate element id "dup"/);
    duplicateTree.dispose();

    const nonHeadingAccordion = mountKit(() =>
      v_flex().child(div().id('bad-trig').role('button').child('Header')),
    );
    expect(() => checkPattern(nonHeadingAccordion, 'accordion')).toThrow(
      /no header button with aria-expanded/,
    );
    nonHeadingAccordion.dispose();
  });
});
