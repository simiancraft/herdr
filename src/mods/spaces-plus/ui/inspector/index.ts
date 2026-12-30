import type { NativeElement } from 'gpui-kit';
import { div } from 'gpui-kit';
import { resolveSelection } from '../../model/select/selection.ts';
import { renderExchangeInspector } from '../demo/exchange.ts';
import { renderWorkstationInspector } from '../demo/workstation.ts';
import { renderAttentionInspector } from './attention.ts';
import { renderBodyInspector } from './body.ts';
import { renderCardInspector } from './card.ts';
import { renderDecisionsInspector } from './decisions.ts';
import { renderEventInspector } from './event.ts';
import type { InspectorProps } from './layout.ts';
import { inspectorFrame } from './layout.ts';
import { renderMachineInspector } from './machine.ts';
import { renderStationInspector } from './station.ts';
import { renderSystemInspector } from './system.ts';

export function renderInspector(props: InspectorProps): NativeElement | null {
  const { t, selection, snapshot, index } = props;
  const resolved = resolveSelection(selection, snapshot, index);

  switch (resolved.kind) {
    case 'none':
      return null;
    case 'gone':
      return inspectorFrame(props, `${resolved.what} unavailable`, 'No longer present', [
        div()
          .text_size(13.5)
          .text_color(t.textMuted)
          .child(
            `This ${resolved.what.toLowerCase()} is no longer present in the current snapshot.`,
          ),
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
