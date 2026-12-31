/**
 * Kitchen-sink catalogue scenes for the composed `preferences` component.
 *
 * Precomputes all group and setting specs at module scope and provides two
 * focused scenes that stay within the QuickJS frame budget while demonstrating
 * live pending-change tracking, per-field revert, cross-group tab counters,
 * text validation guards, and restart-required notices.
 */

import type { KitCatalogueEntry } from '../scene-types.ts';
import {
  type PreferenceGroupSpec,
  type PreferenceValue,
  renderPreferences,
} from './preferences.ts';

const WORKSPACE_GROUPS: readonly PreferenceGroupSpec[] = [
  {
    id: 'telemetry',
    title: 'Telemetry',
    description: 'Configure live metrics collection and polling intervals.',
    settings: [
      {
        kind: 'boolean',
        id: 'streamTelemetry',
        label: 'Live telemetry stream',
        description: 'Stream live frame metrics while inspector panels remain open.',
        defaultValue: true,
      },
      {
        kind: 'choice',
        id: 'sampleProfile',
        label: 'Sampling cadence',
        description: 'Balance metric freshness against background CPU overhead.',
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
        id: 'pollIntervalMs',
        label: 'Polling interval',
        description: 'Milliseconds between background status polls.',
        unit: 'ms',
        min: 100,
        max: 5000,
        step: 100,
        defaultValue: 500,
      },
    ],
  },
  {
    id: 'display',
    title: 'Display',
    description: 'Adjust layout density, color presets, and visual guides.',
    settings: [
      {
        kind: 'choice',
        id: 'densityMode',
        label: 'Interface density',
        description: 'Control vertical padding across toolbars, lists, and forms.',
        presentation: 'segmented',
        options: [
          { value: 'compact', label: 'Compact' },
          { value: 'regular', label: 'Regular' },
        ],
        defaultValue: 'regular',
      },
      {
        kind: 'choice',
        id: 'accentPalette',
        label: 'Color profile',
        description: 'Select the active workspace palette preset.',
        presentation: 'select',
        options: [
          { value: 'neutral', label: 'Neutral' },
          { value: 'cobalt', label: 'Cobalt' },
          { value: 'amber', label: 'Amber' },
        ],
        defaultValue: 'neutral',
      },
      {
        kind: 'boolean',
        id: 'showGridlines',
        label: 'Chart gridlines',
        description: 'Draw subtle reference ticks behind chart plots.',
        defaultValue: true,
      },
    ],
  },
  {
    id: 'network',
    title: 'Network',
    description: 'Control relay transport protocols, retries, and payload compression.',
    settings: [
      {
        kind: 'choice',
        id: 'transportProtocol',
        label: 'Transport protocol',
        description: 'Preferred wire protocol for remote relay links.',
        presentation: 'select',
        options: [
          { value: 'http2', label: 'HTTP/2' },
          { value: 'quic', label: 'QUIC' },
          { value: 'ws', label: 'WebSocket' },
        ],
        defaultValue: 'http2',
      },
      {
        kind: 'number',
        id: 'retryLimit',
        label: 'Retry attempts',
        description: 'Maximum automatic retries before reporting offline.',
        unit: 'tries',
        min: 0,
        max: 10,
        step: 1,
        defaultValue: 3,
      },
      {
        kind: 'boolean',
        id: 'compressFrames',
        label: 'Frame compression',
        description: 'Compress telemetry payloads before transmission.',
        defaultValue: false,
      },
    ],
  },
];

const WORKSPACE_INITIAL_DRAFTS: Readonly<Record<string, PreferenceValue>> = {
  sampleProfile: 'high',
  accentPalette: 'cobalt',
};

const VALIDATION_GROUPS: readonly PreferenceGroupSpec[] = [
  {
    id: 'runtime',
    title: 'Runtime',
    description: 'Validate relay endpoints and graphics backend changes that need a restart.',
    settings: [
      {
        kind: 'text',
        id: 'relayHost',
        label: 'Relay endpoint',
        description: 'HTTPS host receiving diagnostic summaries.',
        placeholder: 'https://relay.example.org',
        defaultValue: 'https://relay.example.org',
        validate: validateHttpsEndpoint,
      },
      {
        kind: 'choice',
        id: 'renderBackend',
        label: 'Render backend',
        description: 'Graphics backend selected for the next launch.',
        presentation: 'select',
        options: [
          { value: 'vulkan', label: 'Vulkan' },
          { value: 'metal', label: 'Metal' },
          { value: 'software', label: 'Software' },
        ],
        defaultValue: 'vulkan',
        restartRequired: true,
      },
    ],
  },
  {
    id: 'baseline',
    title: 'Saved baseline',
    description: 'Clean saved settings with no pending edits.',
    settings: [
      {
        kind: 'boolean',
        id: 'autoCheckUpdates',
        label: 'Check for updates',
        description: 'Verify release signatures automatically on startup.',
        defaultValue: true,
      },
      {
        kind: 'number',
        id: 'cacheBudgetMb',
        label: 'Cache limit',
        description: 'Disk budget reserved for cached asset thumbnails.',
        unit: 'MB',
        min: 64,
        max: 2048,
        step: 64,
        defaultValue: 256,
      },
    ],
  },
];

const VALIDATION_INITIAL_DRAFTS: Readonly<Record<string, PreferenceValue>> = {
  relayHost: 'http://insecure.example.org',
  renderBackend: 'software',
};

export const PREFERENCES_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'preferences',
  title: 'Preferences',
  category: 'layers-and-collections',
  summary:
    'Organize settings into named groups with current values and clear indications of pending changes.',
  parts: ['root', 'groupBody', 'settingRow', 'dirtyIndicator'],
  scenes: [
    {
      id: 'preferences-grouped-pending',
      title: 'Grouped workspace preferences with pending changes',
      description:
        'Three named setting groups with two pre-populated draft edits, cross-group tab counters, per-field revert buttons, and live discard/apply footer actions.',
      render: (ctx) =>
        renderPreferences(ctx, {
          id: 'scene-preferences-workspace',
          title: 'Workspace preferences',
          groups: WORKSPACE_GROUPS,
          defaultDraftValues: WORKSPACE_INITIAL_DRAFTS,
        }),
    },
    {
      id: 'preferences-validation-restart',
      title: 'Compact validation guard and restart-required notice',
      description:
        'Compact preferences contrasting a text validation guard and restart-required warning against a clean saved baseline group.',
      render: (ctx) =>
        renderPreferences(ctx, {
          id: 'scene-preferences-validation',
          title: 'Runtime preferences',
          density: 'compact',
          groups: VALIDATION_GROUPS,
          defaultDraftValues: VALIDATION_INITIAL_DRAFTS,
        }),
    },
  ],
};

function validateHttpsEndpoint(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return 'Endpoint URL is required.';
  if (!trimmed.startsWith('https://')) return 'Endpoint must start with https://.';
  return null;
}
