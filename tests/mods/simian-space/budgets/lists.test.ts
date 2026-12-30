/**
 * Render budget ledger for virtualized Agents and Events list tabs.
 * See `harness.ts` for ledger and ceiling policy (ceilings are raised only on deliberate budget review).
 */

import { registerBudgetSuite } from './harness.ts';
import { LIST_BUDGETS } from './scenes.ts';

registerBudgetSuite('render budgets: virtualized lists', LIST_BUDGETS);
