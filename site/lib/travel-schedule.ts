export type TravelScheduleRow = {
 stopId: string; title: string; date: string; start: string; end: string; added: boolean; conflicts: string[]; conflictSignature?: string;
};
export const travelSchedulePath = (trip: string, revision: number, draft = false) =>
 '/api/travel/plans/schedule?' + new URLSearchParams({ trip, revision: String(revision), ...(draft?{draft:'1'}:{}) });
