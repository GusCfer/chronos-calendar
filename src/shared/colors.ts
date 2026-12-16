export interface AgendaColorPreset {
  name: string;
  hex: string;
  googleEventColorId?: string;
}

/**
 * Official Google Calendar Event Colors (colorId 1..11)
 * Used for bidirectional color sync with Google Calendar.
 */
export const GOOGLE_EVENT_COLORS: Record<string, { name: string; hex: string }> = {
  '1': { name: 'Lavanda', hex: '#7986CB' },
  '2': { name: 'Sálvia', hex: '#33B679' },
  '3': { name: 'Uva (Roxo)', hex: '#8E24AA' },
  '4': { name: 'Flamingo', hex: '#E67C73' },
  '5': { name: 'Banana', hex: '#F6BF26' },
  '6': { name: 'Tangerina', hex: '#F4511E' },
  '7': { name: 'Pavão (Azul)', hex: '#039BE5' },
  '8': { name: 'Grafite', hex: '#616161' },
  '9': { name: 'Mirtilo', hex: '#3F51B5' },
  '10': { name: 'Manjericão', hex: '#0B8043' },
  '11': { name: 'Tomate', hex: '#D50000' },
};

export const AGENDA_COLOR_PRESETS: AgendaColorPreset[] = [
  { name: 'Pavão (Azul)', hex: '#039BE5', googleEventColorId: '7' },
  { name: 'Mirtilo', hex: '#3F51B5', googleEventColorId: '9' },
  { name: 'Lavanda', hex: '#7986CB', googleEventColorId: '1' },
  { name: 'Uva (Roxo)', hex: '#8E24AA', googleEventColorId: '3' },
  { name: 'Flamingo', hex: '#E67C73', googleEventColorId: '4' },
  { name: 'Tomate', hex: '#D50000', googleEventColorId: '11' },
  { name: 'Tangerina', hex: '#F4511E', googleEventColorId: '6' },
  { name: 'Banana', hex: '#F6BF26', googleEventColorId: '5' },
  { name: 'Sálvia', hex: '#33B679', googleEventColorId: '2' },
  { name: 'Manjericão', hex: '#0B8043', googleEventColorId: '10' },
  { name: 'Grafite', hex: '#616161', googleEventColorId: '8' },
  { name: 'Azul Safira', hex: '#2563EB', googleEventColorId: '9' },
];

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.length === 6
        ? clean
        : null;
  if (!full) return null;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return null;
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function googleEventColorIdToHex(colorId?: string): string | undefined {
  if (!colorId) return undefined;
  return GOOGLE_EVENT_COLORS[String(colorId)]?.hex;
}

export function hexToClosestGoogleEventColorId(hex?: string): string | undefined {
  if (!hex) return undefined;
  const normalized = hex.trim().toUpperCase();

  // 1. Exact match against official Google Event colors
  for (const [id, val] of Object.entries(GOOGLE_EVENT_COLORS)) {
    if (val.hex.toUpperCase() === normalized) {
      return id;
    }
  }

  // 2. Exact match against agenda color presets
  const preset = AGENDA_COLOR_PRESETS.find(
    (p) => p.hex.toUpperCase() === normalized && p.googleEventColorId
  );
  if (preset?.googleEventColorId) {
    return preset.googleEventColorId;
  }

  // 3. Fallback: closest RGB match against official Material Google Event colors
  const target = parseHexRgb(hex);
  if (!target) return undefined;

  let bestId: string | undefined;
  let bestDist = Number.POSITIVE_INFINITY;

  for (const [id, val] of Object.entries(GOOGLE_EVENT_COLORS)) {
    const rgb = parseHexRgb(val.hex);
    if (!rgb) continue;
    const dr = target[0] - rgb[0];
    const dg = target[1] - rgb[1];
    const db = target[2] - rgb[2];
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      bestId = id;
    }
  }

  return bestId;
}

export function hexToRgba(hex: string, alpha: number): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) {
    return `rgba(37, 99, 235, ${alpha})`;
  }
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}
