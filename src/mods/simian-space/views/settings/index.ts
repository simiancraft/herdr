/**
 * Chassis for the Settings screen (`views/settings/`).
 *
 * Domain entity: `setup` (Settings); children: `sections` (Factories, Backgrounds,
 * Components, Data, Guide, and About). Renders the section navigation strip from the
 * closed `SETTINGS_SECTIONS` registry and dispatches the active section into
 * `settingsScreenLayout`. Cross-screen sections (`componentsZone`) are passed in
 * as resolved zones from `runtime/canvas-zones.ts` to preserve screen isolation.
 */

import type { Context, NativeElement } from 'gpui-kit';
import type { AboutOpenError, AboutTargetId } from '../../model/about.ts';
import { ICONS } from '../../model/assets.ts';
import { resolveSettingsSection, visibleSettingsSections } from '../../model/nav/settings.ts';
import type { SettingsSection } from '../../model/types.ts';
import { type TabItem, tabs } from '../../ui/tabs.ts';
import { SPACE, type UiTokens } from '../../ui/tokens.ts';
import { settingsScreenLayout } from './layout.ts';
import { renderSettingsAboutSection } from './sections/about.ts';
import { renderSettingsGuideSection, type SettingsGuideSectionProps } from './sections/guide.ts';

export interface SettingsScreenProps {
  readonly scroll?: import('gpui-base').ScrollHandle | null | undefined;
  readonly t: UiTokens;
  readonly activeSection: SettingsSection;
  readonly canvasWidth: number;
  readonly narrowWindow: boolean;
  readonly focusedMemberId: string | null;
  readonly guide?: Omit<SettingsGuideSectionProps, 't' | 'narrowWindow'> | undefined;
  readonly componentsZone: NativeElement | null;
  readonly dataZone?: NativeElement | null;
  readonly factoriesZone?: NativeElement | null;
  readonly backgroundsZone?: NativeElement | null;
  readonly aboutOpenError: AboutOpenError | null;
  readonly aboutLaunchAvailable?: boolean;
  readonly onSelectSection: (section: SettingsSection, cx: Context) => void;
  readonly onOpenAboutLink: (targetId: AboutTargetId, cx: Context) => void;
}

/** Renders the Settings screen with its section switcher and active section body. */
export function renderSettingsScreen(props: SettingsScreenProps): NativeElement {
  const activeSection = resolveSettingsSection(props.activeSection);
  const sections = visibleSettingsSections();
  const sectionItems: TabItem[] = sections.map((sec) => ({
    id: `settings-sec-${sec.id}`,
    label: sec.label,
    icon:
      props.canvasWidth < 380
        ? null
        : {
            components: ICONS.components,
            data: ICONS.activity,
            guide: ICONS.universe,
            about: ICONS.brandSimiancraft,
            backgrounds: ICONS.backgrounds,
            factories: ICONS.factory,
          }[sec.id],
    orientation: props.canvasWidth >= 520 ? 'stacked' : 'horizontal',
    selected: activeSection === sec.id,
    focused: props.focusedMemberId === `settings-sec-${sec.id}`,
    size: props.narrowWindow ? 'sm' : 'md',
    tooltip: sec.summary,
    onSelect: (cx) => props.onSelectSection(sec.id, cx),
  }));

  const sectionsNavZone = tabs(props.t, {
    id: 'settings-section-tabs',
    items: sectionItems,
    gap: SPACE.s10,
    wrap: true,
    fullWidth: true,
  });

  const contentZone = resolveSectionContentZone(props, activeSection);

  return settingsScreenLayout({
    t: props.t,
    narrowWindow: props.narrowWindow,
    sectionsNavZone,
    contentZone,
  });
}

function resolveSectionContentZone(
  props: SettingsScreenProps,
  section: SettingsSection,
): NativeElement {
  switch (section) {
    case 'factories':
      if (props.factoriesZone !== null && props.factoriesZone !== undefined) {
        return props.factoriesZone;
      }
      return renderSettingsGuideSection({ t: props.t, narrowWindow: props.narrowWindow });
    case 'backgrounds':
      if (props.backgroundsZone !== null && props.backgroundsZone !== undefined) {
        return props.backgroundsZone;
      }
      return (
        props.factoriesZone ??
        renderSettingsGuideSection({ t: props.t, narrowWindow: props.narrowWindow })
      );
    case 'components':
      if (props.componentsZone !== null) {
        return props.componentsZone;
      }
      return (
        props.factoriesZone ??
        renderSettingsGuideSection({ t: props.t, narrowWindow: props.narrowWindow })
      );
    case 'data':
      if (props.dataZone !== null && props.dataZone !== undefined) {
        return props.dataZone;
      }
      return (
        props.factoriesZone ??
        renderSettingsGuideSection({ t: props.t, narrowWindow: props.narrowWindow })
      );
    case 'guide':
      return renderSettingsGuideSection({
        ...props.guide,
        t: props.t,
        narrowWindow: props.narrowWindow,
      });
    case 'about':
      return renderSettingsAboutSection({
        scroll: props.scroll,
        t: props.t,
        canvasWidth: props.canvasWidth,
        narrowWindow: props.narrowWindow,
        focusedMemberId: props.focusedMemberId,
        openError: props.aboutOpenError,
        ...(props.aboutLaunchAvailable !== undefined
          ? { launchAvailable: props.aboutLaunchAvailable }
          : {}),
        onOpenLink: props.onOpenAboutLink,
      });
  }
}
