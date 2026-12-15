export interface AgendaColorPreset {
  name: string;
  hex: string;
}

export const AGENDA_COLOR_PRESETS: AgendaColorPreset[] = [
  { name: 'Azul Safira', hex: '#2563EB' },
  { name: 'Índigo', hex: '#4F46E5' },
  { name: 'Violeta', hex: '#7C3AED' },
  { name: 'Rosa', hex: '#DB2777' },
  { name: 'Vermelho Coral', hex: '#E11D48' },
  { name: 'Laranja Âmbar', hex: '#EA580C' },
  { name: 'Dourado', hex: '#CA8A04' },
  { name: 'Verde Esmeralda', hex: '#059669' },
  { name: 'Verde Floresta', hex: '#16A34A' },
  { name: 'Turquesa', hex: '#0D9488' },
  { name: 'Ciano', hex: '#0284C7' },
  { name: 'Grafite', hex: '#475569' },
];

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) {
    return `rgba(37, 99, 235, ${alpha})`;
  }
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
