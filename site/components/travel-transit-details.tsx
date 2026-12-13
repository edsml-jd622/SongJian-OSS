import { UiText as LabelI18n, LocalizedControl as ControlI18n } from "@/components/language";
import type { PlanStop } from '@/lib/travel-plan';
import { transferBuffer, transitConnectionLabel, transitConnections, transitTime, verifiedTransit, type JourneyOption } from '@/lib/travel-transit';

export function TravelTransitDetails({ legs, date }: { legs: NonNullable<JourneyOption['legs']>; date: string }) {
 const connections = transitConnections(legs);
 return <div className="travel-transit-detail">
  {connections.length > 0 && <ControlI18n as="ul" aria-label="换乘间隔">{connections.map((connection,index) =>
   <li key={index} data-tight={connection.minutes < transferBuffer}>{transitConnectionLabel(connection)}</li>)}</ControlI18n>}
  <details>
   <summary><LabelI18n text={"查看逐段时刻"}/></summary>
   <ol className="transit-legs">{legs.map((leg,index) => <li key={index}>
    <span>{transitTime(leg.departure,date)} – {transitTime(leg.arrival,date)} · {leg.label}</span>
    <span>{leg.from} → {leg.to}</span>
   </li>)}</ol>
  </details>
 </div>;
}

export function SavedTransitDetails({ stop, date }: { stop: PlanStop; date: string | null }) {
 const transit = verifiedTransit(stop, date);
 if (!transit) return <small><LabelI18n text={"班次待核实"}/></small>;
 return <>
  <small><LabelI18n text={"Entur 已核对 ·"}/> {transit.route}</small>
  {transit.legs && <TravelTransitDetails legs={transit.legs} date={transit.date}/>}
 </>;
}
