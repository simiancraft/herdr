import type { NativeElement } from 'gpui-kit';
import { resolveSelection } from '../../model/select/selection.ts';
import { emptyState } from '../../ui/empty.ts';
import { inspectorFrame } from './parts/inspector-header.ts';
import { renderAttentionInspector } from './subjects/attention.ts';
import { renderBodyInspector } from './subjects/body.ts';
import { renderCardInspector } from './subjects/card.ts';
import { renderDecisionsInspector } from './subjects/decisions.ts';
import { renderEventInspector } from './subjects/event.ts';
import { renderExchangeInspector } from './subjects/exchange.ts';
import { renderMachineInspector } from './subjects/machine.ts';
import { renderStationInspector } from './subjects/station.ts';
import { renderSystemInspector } from './subjects/system.ts';
import { renderWorkstationInspector } from './subjects/workstation.ts';
import type { InspectorProps } from './types.ts';

export function renderInspector(props: InspectorProps): NativeElement | null {
  const { t, selection, snapshot, index } = props;
  const resolved = resolveSelection(selection, snapshot, index);

  switch (resolved.kind) {
    case 'none':
      return null;
    case 'gone':
      return inspectorFrame(props, `${resolved.what} unavailable`, 'No longer present', [
        emptyState(t, {
          variant: 'inline',
          tone: 'muted',
          size: 'md',
          description: `This ${resolved.what.toLowerCase()} is no longer present in the current snapshot.`,
        }),
      ]);
    case 'machine':
      return renderMachineInspector(props, resolved.machine);
    case 'system':
      return renderSystemInspector(props, resolved.system);
    case 'body':
      return renderBodyInspector(props, resolved.body);
    case 'exchange':
      return renderExchangeInspector(props, resolved.exchange);
    case 'workstation':
      return renderWorkstationInspector(props, resolved.workstation);
    case 'station':
      return renderStationInspector(
        props,
        resolved.factory,
        resolved.factoryIndex,
        resolved.station,
        resolved.cards,
        resolved.unclassified,
      );
    case 'unclassified':
      return renderStationInspector(
        props,
        resolved.factory,
        resolved.factoryIndex,
        null,
        resolved.cards,
        true,
      );
    case 'decisions':
      return renderDecisionsInspector(props, resolved.factory, resolved.stations);
    case 'card':
      return renderCardInspector(
        props,
        resolved.factory,
        resolved.factoryIndex,
        resolved.card,
        resolved.fromStation,
      );
    case 'attention':
      return renderAttentionInspector(props, resolved.items);
    case 'event':
      return renderEventInspector(props, resolved.event);
  }
}
