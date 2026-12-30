/**
 * `checkPattern`: validates a mounted GPUI element tree against a named
 * WAI-ARIA Authoring Practices widget pattern (duplicate IDs, cross-part ARIA
 * references, roles, required states, tab-stop count, and live keyboard behavior),
 * throwing one aggregated diagnostic error when any invariant fails.
 */

import {
  checkDialogPattern,
  checkListboxPattern,
  checkMenuPattern,
  checkTabsPattern,
  checkTreePattern,
} from './patterns-collections.ts';
import {
  checkAccordionPattern,
  checkCheckboxPattern,
  checkDisclosurePattern,
  checkSliderPattern,
  checkSwitchPattern,
  type PatternRecorder,
} from './patterns-controls.ts';
import {
  attrOfNode,
  findAllNodes,
  findDuplicateIds,
  findNodeById,
  type InspectableNode,
  type MountedTreeDriver,
  roleOfNode,
  splitIdList,
} from './tree.ts';

export type WidgetPattern =
  | 'switch'
  | 'checkbox'
  | 'disclosure'
  | 'accordion'
  | 'slider'
  | 'tabs'
  | 'listbox'
  | 'menu'
  | 'tree'
  | 'dialog'
  | 'alertdialog';

const REFERENCE_ATTRS = [
  'aria-controls',
  'aria-labelledby',
  'aria-describedby',
  'aria-activedescendant',
] as const;

const PATTERN_DISPATCH: Readonly<Record<WidgetPattern, (rec: PatternRecorder) => void>> = {
  switch: checkSwitchPattern,
  checkbox: checkCheckboxPattern,
  disclosure: checkDisclosurePattern,
  accordion: checkAccordionPattern,
  slider: checkSliderPattern,
  tabs: checkTabsPattern,
  listbox: checkListboxPattern,
  menu: checkMenuPattern,
  tree: checkTreePattern,
  dialog: (rec) => checkDialogPattern(rec, 'dialog'),
  alertdialog: (rec) => checkDialogPattern(rec, 'alertdialog'),
};

/**
 * Checks `driver`'s rendered element tree against `pattern` and throws an `Error`
 * listing all discovered violations when one or more invariants fail.
 */
export function checkPattern(driver: MountedTreeDriver, pattern: WidgetPattern): void {
  const problems: string[] = [];
  const recorder: PatternRecorder = {
    driver,
    problem: (node: InspectableNode | null, message: string) => {
      problems.push(`${describeNode(node)}: ${message}`);
    },
  };

  checkDuplicateElementIds(recorder);
  checkAriaIdReferences(recorder);
  PATTERN_DISPATCH[pattern](recorder);

  if (problems.length === 0) {
    return;
  }

  const label = problems.length === 1 ? '1 problem' : `${problems.length} problems`;
  throw new Error(
    `checkPattern found ${label} with the "${pattern}" pattern:\n${problems.map((p) => `- ${p}`).join('\n')}`,
  );
}

function checkDuplicateElementIds(rec: PatternRecorder): void {
  const duplicates = findDuplicateIds(rec.driver.root());
  for (const dupId of duplicates) {
    rec.problem(
      findNodeById(rec.driver.root(), dupId),
      `duplicate element id "${dupId}" in rendered tree`,
    );
  }
}

function checkAriaIdReferences(rec: PatternRecorder): void {
  const root = rec.driver.root();
  for (const node of findAllNodes(root)) {
    for (const refAttr of REFERENCE_ATTRS) {
      const raw = attrOfNode(node, refAttr);
      if (raw === undefined) continue;
      for (const targetId of splitIdList(raw)) {
        if (findNodeById(root, targetId) === null) {
          rec.problem(
            node,
            `${refAttr} references id "${targetId}", which is not mounted in the element tree`,
          );
        }
      }
    }
  }
}

function describeNode(node: InspectableNode | null): string {
  if (node === null) return '<tree>';
  const slot = attrOfNode(node, 'data-slot');
  const role = roleOfNode(node);
  const idPart = node.idName !== null ? `#${node.idName}` : '';
  const rolePart = role !== undefined ? `[role=${role}]` : '';
  const slotPart = slot !== undefined ? `<${slot}>` : `<${node.kind}>`;
  return `${slotPart}${idPart}${rolePart}`;
}
