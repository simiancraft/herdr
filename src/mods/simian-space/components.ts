/**
 * The Components screen as a file of its own, `components.js`.
 *
 * Herdr keeps the code of every earlier load of a mod until its window closes. The catalogue and
 * its examples are more than a quarter of this mod, and only this screen draws them, so `main.js`
 * asks for them when the screen opens (`runtime/components-loader.ts`).
 */

import { BUILD_MARK, type ComponentsScreen } from './runtime/components-contract.ts';
import { ComponentsController } from './runtime/components-controller.ts';
import type { ComponentsNeeds } from './views/components/space.ts';

export const buildMark = BUILD_MARK;

export function openComponents(needs: ComponentsNeeds): ComponentsScreen {
  const screen = new ComponentsController(needs);
  screen.init();
  return screen;
}
