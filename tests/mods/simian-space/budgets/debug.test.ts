/**
 * Render budget ledger for the Debug screen and tier-2 generatedBody gallery scenes.
 * See `harness.ts` for ledger and ceiling policy (ceilings are raised only on deliberate budget review).
 */

import { registerBudgetSuite } from './harness.ts';
import { DEBUG_BUDGETS } from './scenes.ts';

registerBudgetSuite('render budgets: debug & body gallery', DEBUG_BUDGETS);
