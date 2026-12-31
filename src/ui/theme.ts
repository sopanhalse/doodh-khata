import { useColorScheme } from 'react-native';

const light = {
  blue: '#1450b8', bg: '#ffffff', soft: '#eaf1fc', ink: '#10203c', dim: '#4d5d7a', link: '#1450b8', red: '#c81e4a',
  mic: '#d9234f', line: '#cfdcf0', page: '#0d3a8a', dark: false,
};
export type Theme = typeof light;
const dark: Theme = {
  blue: '#123a80', bg: '#0e1626', soft: '#1a2740', ink: '#edf3ff', dim: '#a9b8d4', link: '#9cc0ff', red: '#ff8aa5',
  mic: '#d9234f', line: '#2b3b5a', page: '#0a1a38', dark: true,
};
export const useColors = (): Theme => (useColorScheme() === 'dark' ? dark : light);

/** One family per weight: Android ignores fontWeight on custom fonts. */
export const F = { r: 'Mukta_400Regular', m: 'Mukta_600SemiBold', b: 'Mukta_700Bold', h: 'Baloo2_700Bold' };
export const MAX_WIDTH = 560;
export const TAB_BAR = 64;
export const MIC_RISE = 44;
