/**
 * Kitchen-sink catalogue scenes for `password-input`, covering default masked
 * entry beside an explicitly revealed secret and a non-revealable policy-locked
 * field, validation feedback with read-only and disabled guards, and compact vs
 * regular density.
 */

import { v_flex } from 'gpui-base';
import type { NativeElement } from 'gpui-kit';
import { type KitRenderContext, resolveRenderEnvironment } from '../../adapter/render-part.ts';
import type { KitCatalogueEntry } from '../scene-types.ts';
import { renderPasswordInput } from './password-input.ts';

export const PASSWORD_INPUT_CATALOGUE_ENTRY: KitCatalogueEntry = {
  id: 'password-input',
  title: 'Password Input',
  category: 'text-entry',
  summary:
    'Mask a secret by default and expose a clearly indicated reveal control only if supported.',
  parts: ['root', 'field', 'editor', 'reveal', 'message'],
  scenes: [
    {
      id: 'password-input-mask-and-reveal',
      title: 'Masked, revealed, and policy-locked',
      description:
        'Default bullet masking beside an active reveal toggle and a non-revealable field with the reveal control omitted.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-password-input-masking')
          .gap(tokens.space.s8)
          .children([
            renderPasswordInput(ctx, {
              id: 'sink-password-masked',
              ariaLabel: 'Access passphrase',
              defaultValue: 'secret',
              focused: true,
            }),
            renderPasswordInput(ctx, {
              id: 'sink-password-revealed',
              ariaLabel: 'Session token',
              defaultValue: 'token-42',
              defaultRevealed: true,
            }),
            renderPasswordInput(ctx, {
              id: 'sink-password-locked',
              ariaLabel: 'Vault recovery key',
              defaultValue: 'locked99',
              revealable: false,
            }),
          ]);
      },
    },
    {
      id: 'password-input-validation-states',
      title: 'Validation, read-only, and disabled',
      description:
        'Invalid alert feedback, read-only secret inspection, and a disabled secret that stays masked.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-password-input-validation')
          .gap(tokens.space.s8)
          .children([
            renderPasswordInput(ctx, {
              id: 'sink-password-invalid',
              ariaLabel: 'Signing key',
              defaultValue: 'short',
              invalid: true,
              required: true,
              validationMessage: 'Passphrase must be at least 12 characters.',
            }),
            renderPasswordInput(ctx, {
              id: 'sink-password-readonly',
              ariaLabel: 'Provisioned token',
              defaultValue: 'ro-secret-77',
              readOnly: true,
            }),
            renderPasswordInput(ctx, {
              id: 'sink-password-disabled',
              ariaLabel: 'Revoked credential',
              defaultValue: 'sealed-key',
              defaultRevealed: true,
              disabled: true,
            }),
          ]);
      },
    },
    {
      id: 'password-input-density',
      title: 'Compact vs regular density',
      description: 'Compare compact and regular password field geometry with reveal controls.',
      render: (ctx: KitRenderContext): NativeElement => {
        const { tokens } = resolveRenderEnvironment(ctx);
        return v_flex()
          .id('scene-password-input-density')
          .gap(tokens.space.s8)
          .children([
            renderPasswordInput(ctx, {
              id: 'sink-password-compact',
              ariaLabel: 'Compact passphrase',
              defaultValue: 'compact1',
              density: 'compact',
            }),
            renderPasswordInput(ctx, {
              id: 'sink-password-regular',
              ariaLabel: 'Regular passphrase',
              defaultValue: 'regular1',
              density: 'regular',
            }),
          ]);
      },
    },
  ],
};
