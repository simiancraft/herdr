/**
 * Render budget ledger for all right-hand inspector panels.
 * See `harness.ts` for ledger and ceiling policy (ceilings are raised only on deliberate budget review).
 */

import { registerBudgetSuite } from './harness.ts';
import { INSPECTOR_BUDGETS } from './scenes.ts';

registerBudgetSuite('render budgets: inspectors', INSPECTOR_BUDGETS);
