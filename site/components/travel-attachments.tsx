'use client';

import type { PrivateFile } from '@/lib/private-files';
import type { PlanDay } from '@/lib/travel-plan';
import PrivateAttachments from './private-attachments';
import TravelTicketPreview from './travel-ticket-preview';

export default function TravelAttachments({ trip, days, saved, changed, initialFile, onFiles }: { trip: string; days: PlanDay[]; saved: boolean; changed: boolean; initialFile?: File; onFiles?: (files: PrivateFile[]) => void }) {
 const groups = days.map((day, index) => ({ id: day.id, label: day.date ?? '第 ' + (index + 1) + ' 天',
  options: day.stops.map(stop => ({ id: stop.id, label: stop.title })) }));
 return <PrivateAttachments initialFile={initialFile} endpoint={'/api/travel/attachments?trip=' + encodeURIComponent(trip)}
  title="票券附件" noun="票券" empty="这趟旅行还没有票券附件。" unsavedText="保存旅行计划后，即可上传机票、车票和预订确认单。"
  className="travel-plan-card travel-tools travel-ticket-panel" saved={saved} changed={changed} filenameHeader="X-Travel-Filename" groups={groups} onFiles={onFiles}
  preview={file => <TravelTicketPreview trip={trip} file={file} compact/>}/>;
}
