import { describe, expect, test } from 'bun:test';
import {
  collectText,
  findById,
  installKitStandin,
  makeFakeContext,
  type RecordedNode,
} from '../../kit-standin.ts';

await installKitStandin();

const { div } = await import('gpui-kit');
const { createKitHost } = await import('../../../../../src/lib/simian-herdr-ui/adapter/host.ts');
const { defineSkin } = await import('../../../../../src/lib/simian-herdr-ui/skins/contract.ts');
const { renderComponentsTab } = await import(
  '../../../../../src/mods/simian-space/views/components/index.ts'
);

function clickNode(root: RecordedNode, id: string): void {
  const node = findById(root, id);
  expect(node).not.toBeNull();
  if (node?.onClick) {
    node.onClick({ click_count: 1 }, makeFakeContext());
  }
}

describe('views/components screen', () => {
  test('renders diagnostics, density switch, headless badges, and empty state branch', () => {
    const emptyTree = renderComponentsTab({
      entries: [],
      platformLabel: 'windows',
    }) as unknown as RecordedNode;
    expect(findById(emptyTree, 'components-empty-state')).not.toBeNull();

    const host = createKitHost();
    try {
      const tree = renderComponentsTab({
        host,
        platformLabel: 'windows',
        reducedMotion: false,
      }) as unknown as RecordedNode;

      expect(findById(tree, 'components-screen-root')).not.toBeNull();
      const status = findById(tree, 'components-screen-host-status');
      expect(status).not.toBeNull();
      expect(status ? collectText(status).join(' ') : '').toContain('host: windows');
      expect(status ? collectText(status).join(' ') : '').toContain('hex ok');

      const btnBadge = findById(tree, 'components-skin-badge-button');
      expect(btnBadge ? collectText(btnBadge).join(' ') : '').toContain('headless · neutral skin');

      clickNode(tree, 'components-density-compact');
      const compactTree = renderComponentsTab({
        host,
        platformLabel: 'windows',
      }) as unknown as RecordedNode;
      const header = findById(compactTree, 'components-screen-header');
      expect(header ? collectText(header).join(' ') : '').toContain('density: compact');

      clickNode(compactTree, 'components-jump-switch');
      const jumpedTree = renderComponentsTab({
        host,
        platformLabel: 'windows',
      }) as unknown as RecordedNode;
      expect(findById(jumpedTree, 'components-entry-switch')).not.toBeNull();
      expect(findById(jumpedTree, 'components-entry-button')).toBeNull();
    } finally {
      host.dispose();
    }
  });

  test('pages large catalogues without mounting every scene at once and marks skinned entries', () => {
    const entries = Array.from({ length: 9 }, (_unused, idx) => ({
      id: `comp-${idx + 1}`,
      title: `Component ${idx + 1}`,
      category: idx < 6 ? ('basics' as const) : ('text-entry' as const),
      summary: `Summary ${idx + 1}`,
      parts: ['root'],
      scenes: [
        {
          id: `sc-${idx + 1}`,
          title: `Scene ${idx + 1}`,
          description: 'Desc',
          render: () =>
            div()
              .id(`live-scene-${idx + 1}`)
              .child(`Rendered ${idx + 1}`),
        },
      ],
    }));

    const skin = defineSkin({
      name: 'simian-01',
      components: {
        'comp-1': () => ({ root: { base: {} } }),
      },
    });

    const host = createKitHost();
    try {
      const page1 = renderComponentsTab({
        host,
        skin,
        entries,
        pageSize: 4,
      }) as unknown as RecordedNode;

      expect(findById(page1, 'live-scene-1')).not.toBeNull();
      expect(findById(page1, 'live-scene-4')).not.toBeNull();
      expect(findById(page1, 'live-scene-5')).toBeNull();

      const badge1 = findById(page1, 'components-skin-badge-comp-1');
      const badge2 = findById(page1, 'components-skin-badge-comp-2');
      expect(badge1 ? collectText(badge1).join(' ') : '').toBe('skinned · simian-01');
      expect(badge2 ? collectText(badge2).join(' ') : '').toBe('headless · neutral skin');

      clickNode(page1, 'components-page-page-3');
      const last = renderComponentsTab({
        host,
        skin,
        entries,
        pageSize: 4,
      }) as unknown as RecordedNode;
      expect(findById(last, 'live-scene-9')).not.toBeNull();
      expect(findById(last, 'live-scene-8')).toBeNull();
      clickNode(last, 'components-page-page-1');
      const first = renderComponentsTab({
        host,
        skin,
        entries,
        pageSize: 4,
      }) as unknown as RecordedNode;
      expect(findById(first, 'live-scene-1')).not.toBeNull();
      clickNode(first, 'components-page-next');
      const page2 = renderComponentsTab({
        host,
        skin,
        entries,
        pageSize: 4,
      }) as unknown as RecordedNode;
      expect(findById(page2, 'live-scene-1')).toBeNull();
      expect(findById(page2, 'live-scene-5')).not.toBeNull();
      expect(findById(page2, 'live-scene-8')).not.toBeNull();
      expect(findById(page2, 'live-scene-9')).toBeNull();

      clickNode(page2, 'components-cat-text-entry');
      const textOnly = renderComponentsTab({
        host,
        skin,
        entries,
        pageSize: 4,
      }) as unknown as RecordedNode;
      expect(findById(textOnly, 'live-scene-7')).not.toBeNull();
      expect(findById(textOnly, 'live-scene-1')).toBeNull();
    } finally {
      host.dispose();
    }
  });
});
