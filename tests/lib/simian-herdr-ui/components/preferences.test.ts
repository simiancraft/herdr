import { describe, expect, test } from 'bun:test';
import type {
  PreferenceGroupSpec,
  PreferenceSettingSpec,
  PreferencesController,
  PreferenceValue,
} from '../../../../src/lib/simian-herdr-ui/components/preferences/preferences.ts';
import { mountKit, setupKitTestEnv } from '../standin.ts';

await setupKitTestEnv();

const { getPartMeta } = await import('../../../../src/lib/simian-herdr-ui/adapter/meta.ts');
const { createPreferencesController, preferencesPrimitive, renderPreferences } = await import(
  '../../../../src/lib/simian-herdr-ui/components/preferences/preferences.ts'
);
const { PREFERENCES_CATALOGUE_ENTRY } = await import(
  '../../../../src/lib/simian-herdr-ui/components/preferences/scene.ts'
);
const {
  collectNodeText,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  findNodesByRole,
  isNodeDisabled,
} = await import('../../../../src/lib/simian-herdr-ui/testing/tree.ts');

function buildCoreGroups(): readonly PreferenceGroupSpec[] {
  const endpointSpec: PreferenceSettingSpec = {
    kind: 'text',
    id: 'endpointUrl',
    label: 'Relay endpoint',
    description: 'HTTPS host for diagnostic uploads.',
    placeholder: 'https://relay.example.org',
    defaultValue: 'https://relay.example.org',
    validate: (raw) => (raw.trim().startsWith('https://') ? null : 'Must start with https://'),
  };
  return [
    {
      id: 'general',
      title: 'General',
      description: 'Core workspace behavior.',
      settings: [
        {
          kind: 'boolean',
          id: 'autoSave',
          label: 'Auto-save drafts',
          description: 'Persist unsaved buffers automatically.',
          defaultValue: true,
        },
        {
          kind: 'choice',
          id: 'cadence',
          label: 'Refresh cadence',
          presentation: 'segmented',
          options: [
            { value: 'low', label: 'Low' },
            { value: 'balanced', label: 'Balanced' },
            { value: 'high', label: 'High' },
          ],
          defaultValue: 'balanced',
        },
        {
          kind: 'number',
          id: 'pollMs',
          label: 'Polling interval',
          unit: 'ms',
          min: 100,
          max: 5000,
          step: 100,
          defaultValue: 500,
        },
      ],
    },
    {
      id: 'network',
      title: 'Network',
      description: 'Transport and endpoint preferences.',
      settings: [
        {
          kind: 'choice',
          id: 'protocol',
          label: 'Transport protocol',
          presentation: 'select',
          options: [
            { value: 'http2', label: 'HTTP/2' },
            { value: 'quic', label: 'QUIC' },
            { value: 'ws', label: 'WebSocket' },
          ],
          defaultValue: 'http2',
          restartRequired: true,
        },
        endpointSpec,
      ],
    },
  ];
}

function buildFourGroupWorkspace(): readonly PreferenceGroupSpec[] {
  return [
    {
      id: 'telemetry',
      title: 'Telemetry',
      settings: [
        { kind: 'boolean', id: 'tStream', label: 'Live stream', defaultValue: true },
        {
          kind: 'choice',
          id: 'tCadence',
          label: 'Cadence',
          presentation: 'segmented',
          options: [
            { value: 'low', label: 'Low' },
            { value: 'med', label: 'Medium' },
            { value: 'high', label: 'High' },
          ],
          defaultValue: 'med',
        },
        {
          kind: 'number',
          id: 'tInterval',
          label: 'Poll interval',
          unit: 'ms',
          min: 100,
          max: 2000,
          step: 100,
          defaultValue: 400,
        },
        {
          kind: 'text',
          id: 'tPrefix',
          label: 'Metric prefix',
          defaultValue: 'workspace.metrics',
        },
      ],
    },
    {
      id: 'display',
      title: 'Display',
      settings: [
        { kind: 'boolean', id: 'dGrid', label: 'Gridlines', defaultValue: true },
        {
          kind: 'choice',
          id: 'dTheme',
          label: 'Palette',
          presentation: 'select',
          options: [
            { value: 'neutral', label: 'Neutral' },
            { value: 'cobalt', label: 'Cobalt' },
            { value: 'amber', label: 'Amber' },
          ],
          defaultValue: 'neutral',
        },
        {
          kind: 'number',
          id: 'dScale',
          label: 'Text scale',
          unit: '%',
          min: 80,
          max: 150,
          step: 10,
          defaultValue: 100,
        },
        { kind: 'boolean', id: 'dAnim', label: 'Smooth transitions', defaultValue: true },
      ],
    },
    {
      id: 'network',
      title: 'Network',
      settings: [
        {
          kind: 'choice',
          id: 'nProto',
          label: 'Protocol',
          presentation: 'select',
          options: [
            { value: 'http2', label: 'HTTP/2' },
            { value: 'quic', label: 'QUIC' },
          ],
          defaultValue: 'http2',
        },
        {
          kind: 'number',
          id: 'nRetries',
          label: 'Retry limit',
          unit: 'tries',
          min: 0,
          max: 10,
          step: 1,
          defaultValue: 3,
        },
        { kind: 'boolean', id: 'nCompress', label: 'Compression', defaultValue: false },
        {
          kind: 'text',
          id: 'nHost',
          label: 'Relay host',
          defaultValue: 'https://relay.example.org',
        },
      ],
    },
    {
      id: 'storage',
      title: 'Storage',
      settings: [
        {
          kind: 'number',
          id: 'sCacheMb',
          label: 'Cache budget',
          unit: 'MB',
          min: 64,
          max: 2048,
          step: 64,
          defaultValue: 256,
        },
        { kind: 'boolean', id: 'sCompact', label: 'Compact snapshots', defaultValue: true },
        {
          kind: 'choice',
          id: 'sRetention',
          label: 'Log retention',
          presentation: 'segmented',
          options: [
            { value: '7d', label: '7d' },
            { value: '30d', label: '30d' },
            { value: '90d', label: '90d' },
          ],
          defaultValue: '30d',
        },
        {
          kind: 'text',
          id: 'sBucket',
          label: 'Archive prefix',
          defaultValue: 'archives/main',
        },
      ],
    },
  ];
}

describe('components/preferences', () => {
  test('edits boolean, segmented, select, number, and text controls, preserves drafts across tabs, reverts, discards, and applies', () => {
    const groups = buildCoreGroups();
    const draftEvents: Array<{ id: string; next: PreferenceValue; dirty: readonly string[] }> = [];
    const applyEvents: Array<{
      committed: Readonly<Record<string, PreferenceValue>>;
      appliedIds: readonly string[];
    }> = [];
    const discardEvents: Readonly<Record<string, PreferenceValue>>[] = [];
    const groupEvents: string[] = [];
    const controller: PreferencesController = createPreferencesController();

    const driver = mountKit((ctx) =>
      renderPreferences(ctx, {
        id: 'prefs',
        title: 'Workspace preferences',
        groups,
        controller,
        onDraftChange: (id, next, dirty) => draftEvents.push({ id, next, dirty }),
        onApply: (committed, appliedIds) => applyEvents.push({ committed, appliedIds }),
        onDiscard: (restored) => discardEvents.push(restored),
        onActiveGroupChange: (g) => groupEvents.push(g),
      }),
    );

    try {
      expect(findDuplicateIds(driver.root())).toEqual([]);
      expect(collectNodeText(driver.root()).join(' ')).toContain('Saved');
      expect(collectNodeText(driver.root()).join(' ')).toContain('All changes saved');
      const discardInit = findNodeById(driver.root(), 'prefs-discard');
      const applyInit = findNodeById(driver.root(), 'prefs-apply');
      expect(discardInit).not.toBeNull();
      expect(applyInit).not.toBeNull();
      if (discardInit !== null) expect(isNodeDisabled(discardInit)).toBe(true);
      if (applyInit !== null) expect(isNodeDisabled(applyInit)).toBe(true);

      // Edit boolean switch -> dirty indicator + Revert appear
      driver.click('prefs-ctrl-autoSave');
      expect(controller.current()?.isDirty('autoSave')).toBe(true);
      expect(collectNodeText(driver.root()).join(' ')).toContain('1 pending change');
      expect(collectNodeText(driver.root()).join(' ')).toContain('Pending · was Enabled');
      expect(findNodeById(driver.root(), 'prefs-revert-autoSave')).not.toBeNull();

      // Edit segmented choice control
      driver.click('prefs-ctrl-cadence-segment-high');
      expect(controller.current()?.getDraftValues().cadence).toBe('high');
      expect(collectNodeText(driver.root()).join(' ')).toContain('2 pending changes');
      expect(collectNodeText(driver.root()).join(' ')).toContain('Pending · was Balanced');

      // Edit number input via increment button
      driver.click('prefs-ctrl-pollMs-increment');
      expect(controller.current()?.getDraftValues().pollMs).toBe(600);
      expect(collectNodeText(driver.root()).join(' ')).toContain('3 pending changes');
      expect(collectNodeText(driver.root()).join(' ')).toContain('Pending · was 500 ms');

      // Per-setting Revert restores only autoSave
      driver.click('prefs-revert-autoSave');
      expect(controller.current()?.isDirty('autoSave')).toBe(false);
      expect(controller.current()?.getDirtyCount()).toBe(2);
      expect(findNodeById(driver.root(), 'prefs-revert-autoSave')).toBeNull();

      // Switch to Network tab -> General tab shows dirty count (2) and drafts survive
      driver.click('prefs-tabs-tab-network');
      expect(groupEvents).toEqual(['network']);
      const generalTab = findNodeById(driver.root(), 'prefs-tabs-tab-general');
      expect(generalTab).not.toBeNull();
      if (generalTab !== null) {
        expect(collectNodeText(generalTab).join(' ')).toContain('General (2)');
      }

      // Edit select choice control (also restartRequired)
      driver.click('prefs-ctrl-protocol-trigger');
      const quicOption = findAllNodes(driver.root()).find(
        (n) => n.idName?.endsWith('-option-quic') === true,
      );
      expect(quicOption).not.toBeUndefined();
      if (quicOption !== undefined) {
        driver.click(quicOption);
      }
      expect(controller.current()?.getDraftValues().protocol).toBe('quic');
      expect(collectNodeText(driver.root()).join(' ')).toContain('Pending · was HTTP/2');
      expect(collectNodeText(driver.root()).join(' ')).toContain(
        'Restart required after applying pending changes.',
      );
      const alertNodes = findNodesByRole(driver.root(), ['alert']);
      expect(
        alertNodes.some((n) =>
          collectNodeText(n).join(' ').includes('Restart required after applying pending changes.'),
        ),
      ).toBe(true);

      // Edit text input via keyboard Backspace (removes trailing 'g', still valid https://)
      driver.focus('prefs-ctrl-endpointUrl-editor');
      driver.pressKey('Backspace');
      expect(controller.current()?.getDraftValues().endpointUrl).toBe('https://relay.example.or');
      expect(controller.current()?.getDirtyCount()).toBe(4);
      expect(collectNodeText(driver.root()).join(' ')).toContain('4 pending changes');

      // Switch back to General -> Network tab shows dirty count (2)
      driver.click('prefs-tabs-tab-general');
      const netTab = findNodeById(driver.root(), 'prefs-tabs-tab-network');
      expect(netTab).not.toBeNull();
      if (netTab !== null) {
        expect(collectNodeText(netTab).join(' ')).toContain('Network (2)');
      }

      // Apply changes commits baseline and clears dirty markers
      driver.click('prefs-apply');
      expect(applyEvents.length).toBe(1);
      expect(applyEvents[0]?.appliedIds).toEqual(['cadence', 'pollMs', 'protocol', 'endpointUrl']);
      expect(applyEvents[0]?.committed.cadence).toBe('high');
      expect(applyEvents[0]?.committed.pollMs).toBe(600);
      expect(applyEvents[0]?.committed.protocol).toBe('quic');
      expect(controller.current()?.getDirtyCount()).toBe(0);
      expect(collectNodeText(driver.root()).join(' ')).toContain('Saved');
      expect(collectNodeText(driver.root()).join(' ')).toContain('All changes saved');

      // Make another edit and Discard changes
      driver.click('prefs-ctrl-autoSave');
      expect(controller.current()?.getDirtyCount()).toBe(1);
      driver.click('prefs-discard');
      expect(discardEvents.length).toBe(1);
      expect(discardEvents[0]?.autoSave).toBe(true);
      expect(controller.current()?.getDirtyCount()).toBe(0);
      expect(draftEvents.length).toBeGreaterThan(0);
    } finally {
      driver.dispose();
    }
  });

  test('blocks Apply while text validation fails and enforces readOnly and disabled guards', () => {
    const groups = buildCoreGroups();
    const controller = createPreferencesController();
    let applyCount = 0;

    const driver = mountKit((ctx) =>
      renderPreferences(ctx, {
        id: 'prefs-val',
        groups,
        defaultActiveGroupId: 'network',
        defaultDraftValues: { endpointUrl: 'http://invalid.example.org' },
        controller,
        onApply: () => {
          applyCount += 1;
        },
      }),
    );

    try {
      expect(collectNodeText(driver.root()).join(' ')).toContain('Must start with https://');
      const applyBtn = findNodeById(driver.root(), 'prefs-val-apply');
      expect(applyBtn).not.toBeNull();
      if (applyBtn !== null) expect(isNodeDisabled(applyBtn)).toBe(true);
      expect(controller.current()?.hasValidationErrors()).toBe(true);
      expect(controller.current()?.applyChanges()).toBe(false);
      expect(applyCount).toBe(0);

      // Fix validation error -> Apply succeeds
      controller.current()?.setDraftValue('endpointUrl', 'https://valid.example.org');
      driver.rerender();
      const applyBtnReady = findNodeById(driver.root(), 'prefs-val-apply');
      expect(applyBtnReady).not.toBeNull();
      if (applyBtnReady !== null) expect(isNodeDisabled(applyBtnReady)).toBe(false);
      driver.click('prefs-val-apply');
      expect(applyCount).toBe(1);
    } finally {
      driver.dispose();
    }

    // Read-only allows browsing tabs but blocks editing, revert, discard, and apply
    const roInst = preferencesPrimitive.create({
      id: 'prefs-ro-prim',
      groups,
      defaultDraftValues: { cadence: 'high' },
      readOnly: true,
    });
    expect(roInst.api.setDraftValue('autoSave', false)).toBe(false);
    expect(roInst.api.revertSetting('cadence')).toBe(false);
    expect(roInst.api.discardAll()).toBe(false);
    expect(roInst.api.applyChanges()).toBe(false);
    expect(roInst.api.setActiveGroup('network')).toBe(true);

    // Disabled blocks both editing and tab switching
    const disInst = preferencesPrimitive.create({
      id: 'prefs-dis-prim',
      groups,
      defaultDraftValues: { cadence: 'high' },
      disabled: true,
    });
    expect(disInst.api.setDraftValue('autoSave', false)).toBe(false);
    expect(disInst.api.revertSetting('cadence')).toBe(false);
    expect(disInst.api.discardAll()).toBe(false);
    expect(disInst.api.applyChanges()).toBe(false);
    expect(disInst.api.setActiveGroup('network')).toBe(false);
  });

  test('renders all catalogue scenes cleanly in regular and compact density within the skin-part budget', () => {
    let regularSceneSkinParts = 0;

    for (const scene of PREFERENCES_CATALOGUE_ENTRY.scenes) {
      for (const density of ['regular', 'compact'] as const) {
        const view = mountKit((ctx) => scene.render({ ...ctx, density }));
        try {
          const root = view.root();
          expect(findDuplicateIds(root)).toEqual([]);
          if (density === 'regular') {
            const parts = findAllNodes(root).filter((n) => getPartMeta(n) !== undefined);
            regularSceneSkinParts += parts.length;
          }
        } finally {
          view.dispose();
        }
      }
    }

    expect(regularSceneSkinParts).toBeLessThanOrEqual(160);
  });

  test('realistic 4-group / 16-setting workspace mounts only the active group with bounded elements and skinParts', () => {
    const groups = buildFourGroupWorkspace();
    const driver = mountKit((ctx) =>
      renderPreferences(ctx, {
        id: 'prefs-scale',
        title: 'System preferences',
        groups,
        defaultDraftValues: {
          tCadence: 'high',
          dTheme: 'cobalt',
          nProto: 'quic',
          sCacheMb: 512,
        },
      }),
    );

    try {
      const root = driver.root();
      expect(findDuplicateIds(root)).toEqual([]);

      // Active group (telemetry) controls are mounted; inactive groups are NOT mounted
      expect(findNodeById(root, 'prefs-scale-field-tStream')).not.toBeNull();
      expect(findNodeById(root, 'prefs-scale-field-tPrefix')).not.toBeNull();
      expect(findNodeById(root, 'prefs-scale-field-dGrid')).toBeNull();
      expect(findNodeById(root, 'prefs-scale-field-nProto')).toBeNull();
      expect(findNodeById(root, 'prefs-scale-field-sCacheMb')).toBeNull();

      // Inactive group tabs still display accurate dirty counts
      const displayTab = findNodeById(root, 'prefs-scale-tabs-tab-display');
      const networkTab = findNodeById(root, 'prefs-scale-tabs-tab-network');
      const storageTab = findNodeById(root, 'prefs-scale-tabs-tab-storage');
      expect(displayTab !== null ? collectNodeText(displayTab).join(' ') : '').toContain(
        'Display (1)',
      );
      expect(networkTab !== null ? collectNodeText(networkTab).join(' ') : '').toContain(
        'Network (1)',
      );
      expect(storageTab !== null ? collectNodeText(storageTab).join(' ') : '').toContain(
        'Storage (1)',
      );

      const allNodes = findAllNodes(root);
      const skinParts = allNodes.filter((n) => getPartMeta(n) !== undefined);
      const ownParts = skinParts.filter((n) => getPartMeta(n)?.component === 'preferences');

      // Bounded counts for QuickJS frame budget
      expect(ownParts.length).toBeLessThanOrEqual(10);
      expect(skinParts.length).toBeLessThanOrEqual(110);
      expect(allNodes.length).toBeLessThanOrEqual(160);
    } finally {
      driver.dispose();
    }
  });
});
