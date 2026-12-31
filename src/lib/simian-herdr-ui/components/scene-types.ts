/**
 * Shared types for component catalogue entries and kitchen-sink scenes.
 */

import type { NativeElement } from 'gpui-kit';
import type { KitRenderContext } from '../adapter/render-part.ts';
import type { KitSkin } from '../skins/contract.ts';

export type KitComponentCategory =
  'basics' | 'text-entry' | 'layers-and-collections' | 'canvas-and-charts' | `custom:${string}`;

export const KIT_COMPONENT_CATEGORIES: readonly KitComponentCategory[] = [
  'basics',
  'text-entry',
  'layers-and-collections',
  'canvas-and-charts',
];

export const KIT_CATEGORY_LABELS: Readonly<Record<KitComponentCategory, string>> = {
  basics: 'Basics',
  'text-entry': 'Text entry',
  'layers-and-collections': 'Layers & collections',
  'canvas-and-charts': 'Canvas & charts',
};

export interface KitComponentScene {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly render: (ctx: KitRenderContext) => NativeElement;
}

export interface KitCatalogueEntry {
  readonly id: string;
  readonly title: string;
  readonly category: KitComponentCategory;
  readonly summary: string;
  readonly parts: readonly string[];
  readonly scenes: readonly KitComponentScene[];
}

/**
 * Reports whether `entryId` currently renders under the headless neutral skin
 * or a dedicated custom skin rule.
 */
export function resolveEntrySkinStatus(
  skin: KitSkin,
  entryId: string,
): { readonly skinned: boolean; readonly label: string } {
  const hasCustomRule = skin.name !== 'neutral' && skin.components[entryId] !== undefined;
  if (hasCustomRule) {
    return { skinned: true, label: `skinned · ${skin.name}` };
  }
  return { skinned: false, label: 'headless · neutral skin' };
}
