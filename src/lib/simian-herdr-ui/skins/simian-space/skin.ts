import { defineSkin } from '../contract.ts';
import { accordion } from './accordion.ts';
import { button } from './button.ts';
import { switchSkin } from './switch.ts';
export const SIMIAN_SPACE_SKIN = defineSkin({
  name: 'simian-space',
  components: { button, switch: switchSkin, accordion },
});
