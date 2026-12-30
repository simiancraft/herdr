/**
 * Render budget ledger for Factory views and standalone Shell chrome strips/cards.
 * See `harness.ts` for ledger and ceiling policy (ceilings are raised only on deliberate budget review).
 */

import { registerBudgetSuite } from './harness.ts';
import { FACTORY_AND_SHELL_BUDGETS } from './scenes.ts';

registerBudgetSuite('render budgets: factory & shell', FACTORY_AND_SHELL_BUDGETS);
