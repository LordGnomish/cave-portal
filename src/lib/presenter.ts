export type Availability = 'measured' | 'estimated' | 'stale' | 'missing' | 'unsupported' | 'contradictory';
export type Freshness = 'fresh' | 'stale' | 'offline';
export interface CapabilityView { id: string; label: string; displayValue: string | null; availability: Availability }
export interface RoomModeViewModel { mode: 'room' | 'home'; label: string; capabilities: CapabilityView[]; freshness: Freshness }
export function valueText(c: CapabilityView): string {
  switch(c.availability) {
    case 'measured': case 'estimated': case 'stale': return c.displayValue ?? 'No reading';
    case 'missing': return 'Not reported';
    case 'unsupported': return 'Not supported';
    case 'contradictory': return 'Value withheld';
    default: return 'Unknown';
  }
}
export function statusText(c: CapabilityView): string {
  switch(c.availability) {
    case 'measured': return 'Measured';
    case 'estimated': return 'Estimated';
    case 'stale': return 'Last known value';
    case 'missing': return 'Missing';
    case 'unsupported': return 'Unsupported';
    case 'contradictory': return 'Conflicting readings';
    default: return 'Unknown';
  }
}
export function bannerText(f: Freshness): string | null {
  return f === 'fresh' ? null : f === 'offline' ? 'Offline — values may be out of date.' : 'Stale data — values may be out of date.';
}
