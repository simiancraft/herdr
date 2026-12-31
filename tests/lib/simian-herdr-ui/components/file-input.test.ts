import { describe, expect, test } from 'bun:test';
import type { InspectableNode } from '../../../../src/lib/simian-herdr-ui/testing/tree.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { createFileInputController, fileInputPrimitive, renderFileInput } = await import(
  '../../../../src/lib/simian-herdr-ui/components/file-input/file-input.ts'
);
const { FILE_INPUT_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/file-input/scene.ts'
);
const {
  attrOfNode,
  collectNodeText,
  findNodeById,
  findNodesByRole,
  findNodesBySlot,
  gpuiRoleOfNode,
  isNodeDisabled,
  readLastCallArg,
  roleOfNode,
  tabStopInfoOf,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

function mustNode(root: InspectableNode, id: string): InspectableNode {
  const found = findNodeById(root, id);
  if (found === null) {
    throw new Error(`Expected node with id "${id}"`);
  }
  return found;
}

describe('components/file-input', () => {
  test('supports async pickFiles with pending spinner, selection, start-ellipsis path, and full-path tooltip', async () => {
    let resolvePick: ((paths: readonly string[] | null) => void) | undefined;
    const changes: Array<{ files: readonly string[]; reason: string }> = [];

    const view = mountKit((ctx) =>
      renderFileInput(ctx, {
        id: 'fi-async',
        ariaLabel: 'Blueprint file',
        pickFiles: () =>
          new Promise<readonly string[] | null>((resolve) => {
            resolvePick = resolve;
          }),
        onFilesChange: (files, details) => {
          changes.push({ files, reason: details.reason });
        },
      }),
    );

    try {
      expect(fileInputPrimitive.definitionName).toBe('file-input');
      expect(roleOfNode(view.root())).toBe('group');
      expect(findNodeById(view.root(), 'fi-async-list')).toBeNull();
      expect(findNodeById(view.root(), 'fi-async-spinner')).toBeNull();
      expect(collectNodeText(mustNode(view.root(), 'fi-async-trigger'))).toEqual([
        'Choose file...',
      ]);

      view.click('fi-async-trigger');
      expect(findNodeById(view.root(), 'fi-async-spinner')).not.toBeNull();
      expect(attrOfNode(view.root(), 'aria-busy')).toBe('true');

      resolvePick?.(['/workspace/configs/blueprint.toml']);
      await flushMicrotasks();
      view.rerender();

      expect(findNodeById(view.root(), 'fi-async-spinner')).toBeNull();
      expect(changes).toEqual([{ files: ['/workspace/configs/blueprint.toml'], reason: 'pick' }]);
      expect(collectNodeText(mustNode(view.root(), 'fi-async-trigger'))).toEqual([
        'Replace file...',
      ]);

      const listNode = mustNode(view.root(), 'fi-async-list');
      expect(gpuiRoleOfNode(listNode)).toBe('list');

      const itemNode = mustNode(view.root(), 'fi-async-item-0');
      expect(gpuiRoleOfNode(itemNode)).toBe('list_item');
      expect(collectNodeText(itemNode)).toContain('blueprint.toml');

      const pathNode = mustNode(view.root(), 'fi-async-path-0');
      expect(pathNode.tooltipText).toBe('/workspace/configs/blueprint.toml');
      expect(pathNode.calls.some((c) => c.method === 'text_ellipsis_start')).toBe(true);
    } finally {
      view.dispose();
    }
  });

  test('replaces existing single-file selection vs appends and deduplicates in multiple mode', async () => {
    const singleReasons: string[] = [];

    const singleView = mountKit((ctx) =>
      renderFileInput(ctx, {
        id: 'fi-single',
        defaultFiles: ['/workspace/configs/first.toml'],
        pickFiles: () => Promise.resolve(['/workspace/configs/second.toml']),
        onFilesChange: (_files, details) => {
          singleReasons.push(details.reason);
        },
      }),
    );

    try {
      expect(collectNodeText(mustNode(singleView.root(), 'fi-single-trigger'))).toEqual([
        'Replace file...',
      ]);
      singleView.click('fi-single-trigger');
      await flushMicrotasks();
      singleView.rerender();

      expect(singleReasons).toEqual(['replace']);
      const paths = findNodesBySlot(singleView.root(), 'file-input-path').flatMap(collectNodeText);
      expect(paths).toEqual(['/workspace/configs/second.toml']);
    } finally {
      singleView.dispose();
    }

    const multiLog: Array<{ files: readonly string[]; reason: string }> = [];
    const multiView = mountKit((ctx) =>
      renderFileInput(ctx, {
        id: 'fi-multi',
        multiple: true,
        defaultFiles: ['/workspace/configs/alpha.json'],
        pickFiles: () =>
          Promise.resolve(['/workspace/configs/alpha.json', '/workspace/configs/beta.json']),
        onFilesChange: (files, details) => {
          multiLog.push({ files, reason: details.reason });
        },
      }),
    );

    try {
      expect(collectNodeText(mustNode(multiView.root(), 'fi-multi-trigger'))).toEqual([
        'Choose file...',
      ]);
      multiView.click('fi-multi-trigger');
      await flushMicrotasks();
      multiView.rerender();

      expect(multiLog).toEqual([
        {
          files: ['/workspace/configs/alpha.json', '/workspace/configs/beta.json'],
          reason: 'pick',
        },
      ]);
      const paths = findNodesBySlot(multiView.root(), 'file-input-path').flatMap(collectNodeText);
      expect(paths).toEqual(['/workspace/configs/alpha.json', '/workspace/configs/beta.json']);
    } finally {
      multiView.dispose();
    }
  });

  test('canceling pickFiles (null return) leaves existing selection intact without firing onFilesChange', async () => {
    let changeCount = 0;
    const view = mountKit((ctx) =>
      renderFileInput(ctx, {
        id: 'fi-cancel',
        defaultFiles: ['/workspace/configs/keep.toml'],
        pickFiles: () => Promise.resolve(null),
        onFilesChange: () => {
          changeCount += 1;
        },
      }),
    );

    try {
      view.click('fi-cancel-trigger');
      await flushMicrotasks();
      view.rerender();

      expect(changeCount).toBe(0);
      expect(findNodeById(view.root(), 'fi-cancel-error')).toBeNull();
      const paths = findNodesBySlot(view.root(), 'file-input-path').flatMap(collectNodeText);
      expect(paths).toEqual(['/workspace/configs/keep.toml']);
    } finally {
      view.dispose();
    }
  });

  test('accepts dropped OS paths via native .on_drop handler on dropzone', () => {
    const events: Array<{ files: readonly string[]; reason: string }> = [];
    const view = mountKit((ctx) =>
      renderFileInput(ctx, {
        id: 'fi-drop',
        multiple: true,
        acceptExtensions: ['.json', '.toml'],
        onFilesChange: (files, details) => {
          events.push({ files, reason: details.reason });
        },
      }),
    );

    try {
      const dropzone = mustNode(view.root(), 'fi-drop-dropzone');
      const onDrop = readLastCallArg(dropzone, 'on_drop') as
        | ((ev: { paths: string[] }, cx: { notify: () => void }) => void)
        | undefined;
      expect(typeof onDrop).toBe('function');

      let notified = 0;
      onDrop?.(
        { paths: ['/workspace/configs/dropped.toml', '/workspace/configs/schema.json'] },
        {
          notify: () => {
            notified += 1;
          },
        },
      );
      view.rerender();

      expect(notified).toBe(1);
      expect(events).toEqual([
        {
          files: ['/workspace/configs/dropped.toml', '/workspace/configs/schema.json'],
          reason: 'drop',
        },
      ]);
      const paths = findNodesBySlot(view.root(), 'file-input-path').flatMap(collectNodeText);
      expect(paths).toEqual(['/workspace/configs/dropped.toml', '/workspace/configs/schema.json']);
    } finally {
      view.dispose();
    }
  });

  test('validates acceptExtensions after pick/drop and reports picker rejection with role="alert"', async () => {
    let pickResult: readonly string[] = ['/workspace/bin/installer.exe'];
    let shouldReject = false;
    const view = mountKit((ctx) =>
      renderFileInput(ctx, {
        id: 'fi-validate',
        defaultFiles: ['/workspace/configs/valid.toml'],
        acceptExtensions: ['.json', '.toml'],
        pickFiles: () =>
          shouldReject
            ? Promise.reject(new Error('Dialog permission denied.'))
            : Promise.resolve(pickResult),
      }),
    );

    try {
      view.click('fi-validate-trigger');
      await flushMicrotasks();
      view.rerender();

      const errorNode = mustNode(view.root(), 'fi-validate-error');
      expect(roleOfNode(errorNode)).toBe('alert');
      expect(gpuiRoleOfNode(errorNode)).toBe('alert');
      expect(collectNodeText(errorNode).join(' ')).toContain('installer.exe');
      expect(attrOfNode(view.root(), 'aria-invalid')).toBe('true');

      const pathsAfterBadExt = findNodesBySlot(view.root(), 'file-input-path').flatMap(
        collectNodeText,
      );
      expect(pathsAfterBadExt).toEqual(['/workspace/configs/valid.toml']);

      shouldReject = true;
      view.click('fi-validate-trigger');
      await flushMicrotasks();
      view.rerender();

      const pickerErrNode = mustNode(view.root(), 'fi-validate-error');
      expect(collectNodeText(pickerErrNode).join(' ')).toContain('Dialog permission denied.');

      shouldReject = false;
      pickResult = ['/workspace/configs/next.json'];
      view.click('fi-validate-trigger');
      await flushMicrotasks();
      view.rerender();

      expect(findNodeById(view.root(), 'fi-validate-error')).toBeNull();
      expect(findNodesBySlot(view.root(), 'file-input-path').flatMap(collectNodeText)).toEqual([
        '/workspace/configs/next.json',
      ]);
    } finally {
      view.dispose();
    }
  });

  test('removes individual files via per-item remove button and supports imperative controller actions', () => {
    const controller = createFileInputController();
    const reasons: string[] = [];

    const view = mountKit((ctx) =>
      renderFileInput(ctx, {
        id: 'fi-remove',
        multiple: true,
        controller,
        defaultFiles: ['/workspace/configs/a.toml', '/workspace/configs/b.json'],
        onFilesChange: (_files, details) => {
          reasons.push(details.reason);
        },
      }),
    );

    try {
      const remove0 = mustNode(view.root(), 'fi-remove-remove-0');
      expect(roleOfNode(remove0)).toBe('button');
      expect(collectNodeText(remove0)).toEqual(['×']);

      view.click('fi-remove-remove-0');
      expect(reasons).toEqual(['remove']);
      expect(findNodesBySlot(view.root(), 'file-input-path').flatMap(collectNodeText)).toEqual([
        '/workspace/configs/b.json',
      ]);

      controller.call((api) => api.setFiles(['/workspace/configs/c.toml']));
      view.rerender();
      expect(reasons).toEqual(['remove', 'imperative']);
      expect(findNodesBySlot(view.root(), 'file-input-path').flatMap(collectNodeText)).toEqual([
        '/workspace/configs/c.toml',
      ]);

      controller.call((api) => api.clear());
      view.rerender();
      expect(reasons).toEqual(['remove', 'imperative', 'clear']);
      expect(findNodeById(view.root(), 'fi-remove-list')).toBeNull();
    } finally {
      view.dispose();
    }
  });

  test('disables trigger and shows host-unavailable notice when hostAvailable is false while still allowing drop', () => {
    const view = mountKit((ctx) =>
      renderFileInput(ctx, {
        id: 'fi-no-host',
        hostAvailable: false,
      }),
    );

    try {
      const trigger = mustNode(view.root(), 'fi-no-host-trigger');
      expect(isNodeDisabled(trigger)).toBe(true);
      expect(tabStopInfoOf(trigger).tabStop).toBe(false);

      const summary = mustNode(view.root(), 'fi-no-host-summary');
      expect(collectNodeText(summary)).toEqual([
        'Host file dialog unavailable; drop path or inject picker',
      ]);

      view.click('fi-no-host-trigger');
      expect(findNodeById(view.root(), 'fi-no-host-error')).toBeNull();

      const dropzone = mustNode(view.root(), 'fi-no-host-dropzone');
      const onDrop = readLastCallArg(dropzone, 'on_drop') as (
        ev: { paths: string[] },
        cx: { notify: () => void },
      ) => void;
      onDrop({ paths: ['/workspace/configs/dropped-fallback.toml'] }, { notify: () => {} });
      view.rerender();

      expect(findNodesBySlot(view.root(), 'file-input-path').flatMap(collectNodeText)).toEqual([
        '/workspace/configs/dropped-fallback.toml',
      ]);
    } finally {
      view.dispose();
    }
  });

  test('supports controlled files mode without mutating until caller updates files prop', async () => {
    let controlledFiles: readonly string[] = ['/workspace/configs/initial.toml'];
    const proposed: Array<{ files: readonly string[]; reason: string }> = [];

    const view = mountKit((ctx) =>
      renderFileInput(ctx, {
        id: 'fi-controlled',
        files: controlledFiles,
        pickFiles: () => Promise.resolve(['/workspace/configs/updated.toml']),
        onFilesChange: (files, details) => {
          proposed.push({ files, reason: details.reason });
        },
      }),
    );

    try {
      view.click('fi-controlled-trigger');
      await flushMicrotasks();
      view.rerender();

      expect(proposed).toEqual([{ files: ['/workspace/configs/updated.toml'], reason: 'replace' }]);
      expect(findNodesBySlot(view.root(), 'file-input-path').flatMap(collectNodeText)).toEqual([
        '/workspace/configs/initial.toml',
      ]);

      controlledFiles = ['/workspace/configs/updated.toml'];
      view.rerender();
      expect(findNodesBySlot(view.root(), 'file-input-path').flatMap(collectNodeText)).toEqual([
        '/workspace/configs/updated.toml',
      ]);
    } finally {
      view.dispose();
    }
  });

  test('renders every scene in FILE_INPUT_CATALOGUE_ENTRY cleanly with neutral paths', () => {
    expect(FILE_INPUT_CATALOGUE_ENTRY.category).toBe('text-entry');
    expect(FILE_INPUT_CATALOGUE_ENTRY.scenes.length).toBe(3);

    for (const scene of FILE_INPUT_CATALOGUE_ENTRY.scenes) {
      const view = mountKit((ctx) => scene.render(ctx));
      try {
        const root = view.root();
        expect(root.childNodes.length).toBeGreaterThan(0);
        const allText = collectNodeText(root).join('\n');
        expect(allText).not.toMatch(/\/(?:home|Users)\//i);
      } finally {
        view.dispose();
      }
    }

    const failureScene = FILE_INPUT_CATALOGUE_ENTRY.scenes[1];
    expect(failureScene).toBeDefined();
    if (failureScene !== undefined) {
      const failureView = mountKit((ctx) => failureScene.render(ctx));
      try {
        expect(findNodesByRole(failureView.root(), ['alert']).length).toBeGreaterThanOrEqual(2);
      } finally {
        failureView.dispose();
      }
    }
  });
});
