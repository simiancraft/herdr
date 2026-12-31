import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  type CatalogueSnapshot,
  DOC_RELATIVE_PATH,
  END_MARKER,
  loadCatalogue,
  renderCatalogueMarkdown,
  replaceCatalogueBlock,
  START_MARKER,
  syncCatalogueDoc,
} from './kit-docs.ts';

const REPO_ROOT = resolve(import.meta.dir, '..');

describe('kit-docs', () => {
  test('renderCatalogueMarkdown groups entries in category order and sorts alphabetically within each group', () => {
    const sample: CatalogueSnapshot = {
      categories: ['basics', 'text-entry'],
      categoryLabels: { basics: 'Basics', 'text-entry': 'Text entry' },
      entries: [
        {
          id: 'tabs',
          title: 'Tabs',
          category: 'basics',
          summary: 'Switch between views | panels.',
          parts: ['root', 'tab'],
          sceneCount: 4,
        },
        {
          id: 'button',
          title: 'Button',
          category: 'basics',
          summary: 'Trigger an action.',
          parts: ['root', 'label'],
          sceneCount: 3,
        },
        {
          id: 'input',
          title: 'Input',
          category: 'text-entry',
          summary: 'Single-line text.',
          parts: ['root', 'control'],
          sceneCount: 2,
        },
      ],
    };

    const output = renderCatalogueMarkdown(sample);
    expect(output).toContain('**3 components** across **2 groups** (**9 scenes**)');
    expect(output).toContain('### Basics (2)');
    expect(output).toContain('### Text entry (1)');
    expect(output.indexOf('[Button](../src/lib/simian-herdr-ui/components/button/)')).toBeLessThan(
      output.indexOf('[Tabs](../src/lib/simian-herdr-ui/components/tabs/)'),
    );
    expect(output).toContain('Switch between views \\| panels.');
    expect(output).not.toContain('\u2014');
  });

  test('replaceCatalogueBlock swaps only the marker region and rejects missing markers', () => {
    const doc = `# Heading\n\n${START_MARKER}\nold\n${END_MARKER}\n\n## Footer\n`;
    const updated = replaceCatalogueBlock(doc, 'new content');
    expect(updated).toBe(
      `# Heading\n\n${START_MARKER}\n\nnew content\n\n${END_MARKER}\n\n## Footer\n`,
    );
    expect(replaceCatalogueBlock(updated, 'new content')).toBe(updated);
    expect(() => replaceCatalogueBlock('# No markers\n', 'x')).toThrow();
  });

  test('committed docs/simian-herdr-ui.md matches the live catalogue and fails check when stale', async () => {
    const snapshot = await loadCatalogue(REPO_ROOT);
    expect(snapshot.entries.length).toBeGreaterThanOrEqual(80);
    expect(snapshot.categories.length).toBe(4);

    const checkResult = await syncCatalogueDoc(REPO_ROOT, { check: true });
    expect(checkResult.changed).toBe(false);
    expect(checkResult.components).toBe(snapshot.entries.length);

    const scratch = mkdtempSync(join(tmpdir(), 'kit-docs-test-'));
    try {
      mkdirSync(join(scratch, 'docs'), { recursive: true });
      const realDoc = readFileSync(join(REPO_ROOT, DOC_RELATIVE_PATH), 'utf8');
      const stale = replaceCatalogueBlock(realDoc, 'stale list');
      writeFileSync(join(scratch, DOC_RELATIVE_PATH), stale, 'utf8');
      expect(stale).not.toBe(realDoc);
      expect(replaceCatalogueBlock(stale, renderCatalogueMarkdown(snapshot))).toBe(realDoc);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  });
});
