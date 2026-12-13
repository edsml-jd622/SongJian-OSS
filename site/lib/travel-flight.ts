import { z } from 'zod';
import { financeDate } from './finance';

const flightNumber = /^(?!\d{2})[A-Z0-9]{2}\d{1,4}[A-Z]?$/;
export function flightNumberKey(number: string) {
 const value = number.trim().toUpperCase().replace(/\s+/g, '');
 return value.replace(/^([A-Z0-9]{2})0+(?=\d)/, '$1');
}
export const flightReference = z.object({
 number: z.string().max(10).transform(flightNumberKey).pipe(z.string().regex(flightNumber)),
 date: financeDate,
 departure: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
}).strict();
export type FlightReference = z.infer<typeof flightReference>;
export type FlightProvider = 'avinor' | 'aviationstack';
export type FlightState = 'scheduled' | 'updated' | 'departed' | 'landed' | 'cancelled' | 'diverted' | 'incident' | 'unknown';
export type FlightStatus = {
 state: FlightState;
 scheduled: string | null;
 estimated: string | null;
 actual: string | null;
 timeZone: string | null;
 gate: string | null;
 terminal: string | null;
 destination: string | null;
 delayMinutes: number | null;
};
export type FlightStatusResult = {
 provider: FlightProvider;
 checkedAt: string | null;
 kind: 'found' | 'no-match' | 'outside-window' | 'unconfigured' | 'unavailable';
 status?: FlightStatus;
};
