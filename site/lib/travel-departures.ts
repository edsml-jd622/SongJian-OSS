export type TransitStation = { id: string; name: string };
export type TransitDeparture = {
 id: string;
 destination: string;
 line: string;
 mode: string;
 platform: string;
 planned: string;
 expected: string;
 realtime: boolean;
 cancelled: boolean;
};
export type DepartureBoard = { station: string; refreshedAt: string; departures: TransitDeparture[] };

export const transitModes: Record<string, string> = {
 rail: '列车', bus: '巴士', water: '渡轮', tram: '有轨电车', metro: '地铁', coach: '长途巴士',
};
export const norwayClock = new Intl.DateTimeFormat('zh-CN', {
 timeZone: 'Europe/Oslo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
