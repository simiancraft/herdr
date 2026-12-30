/**
 * Single-control and disclosure WAI-ARIA pattern verifiers:
 * `switch`, `checkbox`, `disclosure`, `accordion`, and `slider`.
 */

import {
  accessibleNameOf,
  attrOfNode,
  buildParentMap,
  findClosestRole,
  findNodeById,
  findNodesByRole,
  type InspectableNode,
  isNodeDisabled,
  isNodeReadOnly,
  type MountedTreeDriver,
  roleOfNode,
  splitIdList,
  tabStopInfoOf,
} from './tree.ts';

export interface PatternRecorder {
  readonly driver: MountedTreeDriver;
  readonly problem: (node: InspectableNode | null, message: string) => void;
}

/**
 * Verifies the WAI-ARIA `switch` pattern: role, accessible name, boolean
 * `aria-checked`, tab stop, read-only invariance, and `Space` toggle cycle.
 */
export function checkSwitchPattern(rec: PatternRecorder): void {
  const switches = findNodesByRole(rec.driver.root(), ['switch']);
  if (switches.length === 0) {
    rec.problem(rec.driver.root(), 'has no element with role "switch" (APG switch)');
    return;
  }

  for (const sw of switches) {
    requireAccessibleName(rec, sw, 'switch');
    const checked = attrOfNode(sw, 'aria-checked');
    if (checked !== 'true' && checked !== 'false') {
      rec.problem(
        sw,
        `has aria-checked="${checked ?? 'undefined'}"; expected "true" or "false" (APG switch)`,
      );
    }
    if (!isNodeDisabled(sw)) {
      const stop = tabStopInfoOf(sw);
      if (!stop.tabStop) {
        rec.problem(sw, 'enabled switch is not a keyboard tab stop (APG switch)');
      }
    }
  }

  for (const sw of switches) {
    if (isNodeDisabled(sw) || sw.idName === null) continue;
    verifyKeyToggleCycle(rec, sw.idName, 'Space', 'aria-checked', 2, 'switch');
  }
}

/**
 * Verifies the WAI-ARIA `checkbox` pattern: role, accessible name, tri-state
 * `aria-checked` (`true`, `false`, `mixed`), tab stop, and `Space` toggle cycle.
 */
export function checkCheckboxPattern(rec: PatternRecorder): void {
  const boxes = findNodesByRole(rec.driver.root(), ['checkbox']);
  if (boxes.length === 0) {
    rec.problem(rec.driver.root(), 'has no element with role "checkbox" (APG checkbox)');
    return;
  }

  for (const box of boxes) {
    requireAccessibleName(rec, box, 'checkbox');
    const checked = attrOfNode(box, 'aria-checked');
    if (checked !== 'true' && checked !== 'false' && checked !== 'mixed') {
      rec.problem(
        box,
        `has aria-checked="${checked ?? 'undefined'}"; expected "true", "false", or "mixed" (APG checkbox)`,
      );
    }
    if (!(isNodeDisabled(box) || tabStopInfoOf(box).tabStop)) {
      rec.problem(box, 'enabled checkbox is not a keyboard tab stop (APG checkbox)');
    }
  }

  for (const box of boxes) {
    if (isNodeDisabled(box) || box.idName === null) continue;
    verifyKeyToggleCycle(rec, box.idName, 'Space', 'aria-checked', 3, 'checkbox', true);
  }
}

/**
 * Verifies the WAI-ARIA `disclosure` pattern: button triggers with `aria-expanded`,
 * accessible name, and `Enter` + `Space` toggle cycles.
 */
export function checkDisclosurePattern(rec: PatternRecorder): void {
  const buttons = findNodesByRole(rec.driver.root(), ['button']).filter(
    (node) => attrOfNode(node, 'aria-expanded') !== undefined,
  );
  if (buttons.length === 0) {
    rec.problem(
      rec.driver.root(),
      'has no button with aria-expanded, so it is not a disclosure (APG disclosure)',
    );
    return;
  }

  for (const btn of buttons) {
    requireAccessibleName(rec, btn, 'disclosure');
    const expanded = attrOfNode(btn, 'aria-expanded');
    if (expanded !== 'true' && expanded !== 'false') {
      rec.problem(
        btn,
        `has aria-expanded="${expanded ?? 'undefined'}"; expected "true" or "false" (APG disclosure)`,
      );
    }
  }

  const interactive = buttons.find((b) => !isNodeDisabled(b) && b.idName !== null);
  if (interactive?.idName === undefined || interactive.idName === null) return;
  for (const key of ['Enter', 'Space'] as const) {
    verifyKeyToggleCycle(rec, interactive.idName, key, 'aria-expanded', 2, 'disclosure');
  }
}

/**
 * Verifies the WAI-ARIA `accordion` pattern:
 * - Header triggers have `role="button"`, accessible name, and boolean `aria-expanded`.
 * - Each trigger sits inside a `role="heading"` container carrying `aria-level`.
 * - Every expanded trigger points `aria-controls` at a mounted panel, and any
 *   `role="region"` panel points `aria-labelledby` back at its trigger.
 * - `Enter` and `Space` toggle panel expansion.
 * - `ArrowDown`, `ArrowUp`, `Home`, and `End` move focus across enabled triggers.
 */
export function checkAccordionPattern(rec: PatternRecorder): void {
  const root = rec.driver.root();
  const parents = buildParentMap(root);
  const triggers = findNodesByRole(root, ['button']).filter(
    (node) => attrOfNode(node, 'aria-expanded') !== undefined,
  );
  if (triggers.length === 0) {
    rec.problem(
      root,
      'has no header button with aria-expanded, so it is not an accordion (APG accordion)',
    );
    return;
  }

  for (const trigger of triggers) {
    requireAccessibleName(rec, trigger, 'accordion');
    const heading = findClosestRole(trigger, 'heading', parents);
    if (heading === null) {
      rec.problem(trigger, 'is not wrapped in an element with role="heading" (APG accordion)');
    } else {
      const levelRaw = attrOfNode(heading, 'aria-level');
      const levelNum = levelRaw !== undefined ? Number.parseInt(levelRaw, 10) : Number.NaN;
      if (Number.isNaN(levelNum) || levelNum < 1 || levelNum > 6) {
        rec.problem(
          heading,
          `heading has invalid or missing aria-level="${levelRaw ?? 'undefined'}" (APG accordion)`,
        );
      }
    }

    const expanded = attrOfNode(trigger, 'aria-expanded');
    if (expanded !== 'true' && expanded !== 'false') {
      rec.problem(
        trigger,
        `has aria-expanded="${expanded ?? 'undefined'}"; expected "true" or "false" (APG accordion)`,
      );
    }

    if (expanded === 'true') {
      const controlIds = splitIdList(attrOfNode(trigger, 'aria-controls'));
      const panelId = controlIds[0];
      const panel = panelId !== undefined ? findNodeById(root, panelId) : null;
      if (panel === null) {
        rec.problem(
          trigger,
          'is expanded (aria-expanded="true") but aria-controls does not resolve to a mounted panel (APG accordion)',
        );
      } else if (roleOfNode(panel) === 'region') {
        const labelledIds = splitIdList(attrOfNode(panel, 'aria-labelledby'));
        if (
          labelledIds.length === 0 ||
          (trigger.idName !== null && !labelledIds.includes(trigger.idName))
        ) {
          rec.problem(
            panel,
            'region panel must reference its header trigger via aria-labelledby (APG accordion)',
          );
        }
      }
    }
  }

  const enabledTriggers = triggers.filter((t) => !isNodeDisabled(t) && t.idName !== null);
  const toggleCandidate =
    enabledTriggers.find((t) => attrOfNode(t, 'aria-expanded') === 'false') ?? enabledTriggers[0];

  if (toggleCandidate?.idName !== undefined && toggleCandidate.idName !== null) {
    const candidateId = toggleCandidate.idName;
    for (const key of ['Enter', 'Space'] as const) {
      const snapshotBefore = captureExpandedMap(rec.driver.root());
      const beforeVal = snapshotBefore.get(candidateId);
      rec.driver.focus(candidateId);
      rec.driver.pressKey(key);
      const afterFirst = captureExpandedMap(rec.driver.root()).get(candidateId);
      if (afterFirst === beforeVal) {
        rec.problem(
          findNodeById(rec.driver.root(), candidateId),
          `${key} did not toggle aria-expanded on accordion trigger (APG accordion)`,
        );
      }
      restoreAccordionExpanded(rec.driver, snapshotBefore);
    }
  }

  const navigableTriggers = findNodesByRole(rec.driver.root(), ['button']).filter(
    (t) =>
      attrOfNode(t, 'aria-expanded') !== undefined && t.idName !== null && tabStopInfoOf(t).tabStop,
  );

  if (navigableTriggers.length >= 2) {
    const firstId = navigableTriggers[0]?.idName;
    const secondId = navigableTriggers[1]?.idName;
    const lastId = navigableTriggers[navigableTriggers.length - 1]?.idName;
    if (
      firstId !== undefined &&
      firstId !== null &&
      secondId !== undefined &&
      secondId !== null &&
      lastId !== undefined &&
      lastId !== null
    ) {
      rec.driver.focus(firstId);
      rec.driver.pressKey('ArrowDown');
      if (rec.driver.focusedId() !== secondId) {
        rec.problem(
          findNodeById(rec.driver.root(), firstId),
          `ArrowDown from "${firstId}" should move focus to "${secondId}", got "${rec.driver.focusedId() ?? 'null'}" (APG accordion)`,
        );
      }
      rec.driver.pressKey('ArrowUp');
      if (rec.driver.focusedId() !== firstId) {
        rec.problem(
          findNodeById(rec.driver.root(), secondId),
          `ArrowUp from "${secondId}" should move focus back to "${firstId}", got "${rec.driver.focusedId() ?? 'null'}" (APG accordion)`,
        );
      }
      rec.driver.pressKey('End');
      if (rec.driver.focusedId() !== lastId) {
        rec.problem(
          findNodeById(rec.driver.root(), firstId),
          `End should move focus to last trigger "${lastId}", got "${rec.driver.focusedId() ?? 'null'}" (APG accordion)`,
        );
      }
      rec.driver.pressKey('Home');
      if (rec.driver.focusedId() !== firstId) {
        rec.problem(
          findNodeById(rec.driver.root(), lastId),
          `Home should move focus to first trigger "${firstId}", got "${rec.driver.focusedId() ?? 'null'}" (APG accordion)`,
        );
      }
    }
  }
}

/**
 * Verifies the WAI-ARIA `slider` pattern: role, accessible name, numeric
 * `aria-valuenow` within `[aria-valuemin, aria-valuemax]`, arrow stepping,
 * and `Home` / `End` bounds jumping.
 */
export function checkSliderPattern(rec: PatternRecorder): void {
  const sliders = findNodesByRole(rec.driver.root(), ['slider']);
  if (sliders.length === 0) {
    rec.problem(rec.driver.root(), 'has no element with role "slider" (APG slider)');
    return;
  }

  for (const thumb of sliders) {
    requireAccessibleName(rec, thumb, 'slider');
    const nowRaw = attrOfNode(thumb, 'aria-valuenow');
    const nowVal = nowRaw !== undefined ? Number(nowRaw) : Number.NaN;
    if (Number.isNaN(nowVal)) {
      rec.problem(thumb, 'is missing numeric aria-valuenow (APG slider)');
      continue;
    }
    const minVal = Number(attrOfNode(thumb, 'aria-valuemin') ?? '0');
    const maxVal = Number(attrOfNode(thumb, 'aria-valuemax') ?? '100');
    if (nowVal < minVal || nowVal > maxVal) {
      rec.problem(
        thumb,
        `aria-valuenow (${nowVal}) lies outside [${minVal}, ${maxVal}] (APG slider)`,
      );
    }

    if (isNodeDisabled(thumb) || thumb.idName === null) continue;
    const thumbId = thumb.idName;
    const readNow = (): number =>
      Number(
        attrOfNode(findNodeById(rec.driver.root(), thumbId) ?? thumb, 'aria-valuenow') ?? 'NaN',
      );

    rec.driver.focus(thumbId);
    const startVal = readNow();
    if (isNodeReadOnly(thumb)) {
      rec.driver.pressKey(startVal >= maxVal ? 'ArrowLeft' : 'ArrowRight');
      if (readNow() !== startVal) {
        rec.driver.focus(thumbId);
        rec.problem(thumb, 'aria-readonly="true" slider changed value on arrow key');
      }
      continue;
    }

    const orientation = attrOfNode(thumb, 'aria-orientation') ?? 'horizontal';
    const incKey = orientation === 'vertical' ? 'ArrowUp' : 'ArrowRight';
    const decKey = orientation === 'vertical' ? 'ArrowDown' : 'ArrowLeft';

    if (startVal < maxVal) {
      const before = readNow();
      rec.driver.pressKey(incKey);
      if (!(readNow() > before)) {
        rec.problem(thumb, `${incKey} should increase aria-valuenow from ${before} (APG slider)`);
      }
      const peaked = readNow();
      rec.driver.pressKey(decKey);
      if (!(readNow() < peaked)) {
        rec.problem(thumb, `${decKey} should decrease aria-valuenow from ${peaked} (APG slider)`);
      }
    } else if (startVal > minVal) {
      const before = readNow();
      rec.driver.pressKey(decKey);
      if (!(readNow() < before)) {
        rec.problem(thumb, `${decKey} should decrease aria-valuenow from ${before} (APG slider)`);
      }
      const dipped = readNow();
      rec.driver.pressKey(incKey);
      if (!(readNow() > dipped)) {
        rec.problem(thumb, `${incKey} should increase aria-valuenow from ${dipped} (APG slider)`);
      }
    }

    rec.driver.pressKey('End');
    if (readNow() !== maxVal) {
      rec.problem(
        thumb,
        `End should set aria-valuenow to ${maxVal}, got ${readNow()} (APG slider)`,
      );
    }
    rec.driver.pressKey('Home');
    if (readNow() !== minVal) {
      rec.problem(
        thumb,
        `Home should set aria-valuenow to ${minVal}, got ${readNow()} (APG slider)`,
      );
    }
  }
}

export function requireAccessibleName(
  rec: PatternRecorder,
  node: InspectableNode,
  patternName: string,
): void {
  const name = accessibleNameOf(node, rec.driver.root());
  if (name.length === 0) {
    rec.problem(
      node,
      `element with role "${roleOfNode(node) ?? 'unknown'}" has no accessible name (APG ${patternName})`,
    );
  }
}

function verifyKeyToggleCycle(
  rec: PatternRecorder,
  nodeId: string,
  key: string,
  attrName: string,
  maxPresses: number,
  patternName: string,
  allowMixedOneWay = false,
): void {
  const readVal = (): string | undefined => {
    const found = findNodeById(rec.driver.root(), nodeId);
    return found !== null ? attrOfNode(found, attrName) : undefined;
  };
  const initialNode = findNodeById(rec.driver.root(), nodeId);
  if (initialNode === null) return;

  rec.driver.focus(nodeId);
  const before = readVal();
  const readOnly = isNodeReadOnly(initialNode);
  rec.driver.pressKey(key);
  const afterFirst = readVal();

  if (readOnly) {
    if (afterFirst !== before) {
      rec.problem(
        initialNode,
        `${key} changed ${attrName} from "${before ?? ''}" despite aria-readonly="true" (APG ${patternName})`,
      );
    }
    return;
  }

  if (afterFirst === before) {
    rec.problem(
      initialNode,
      `${key} should change ${attrName} from "${before ?? ''}" (APG ${patternName})`,
    );
    return;
  }

  for (let step = 1; step < maxPresses && readVal() !== before; step += 1) {
    rec.driver.pressKey(key);
  }

  if (readVal() !== before && !(allowMixedOneWay && before === 'mixed')) {
    rec.problem(
      initialNode,
      `repeated ${key} should return ${attrName} back to "${before ?? ''}" (APG ${patternName})`,
    );
  }
}

function captureExpandedMap(root: InspectableNode): Map<string, string> {
  const map = new Map<string, string>();
  for (const btn of findNodesByRole(root, ['button'])) {
    const exp = attrOfNode(btn, 'aria-expanded');
    if (btn.idName !== null && exp !== undefined) {
      map.set(btn.idName, exp);
    }
  }
  return map;
}

function restoreAccordionExpanded(
  driver: MountedTreeDriver,
  desired: ReadonlyMap<string, string>,
): void {
  for (const [id, targetVal] of desired.entries()) {
    const current = findNodeById(driver.root(), id);
    if (current === null || isNodeDisabled(current)) continue;
    if (attrOfNode(current, 'aria-expanded') !== targetVal) {
      driver.focus(id);
      driver.pressKey('Enter');
    }
  }
}
