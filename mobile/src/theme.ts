import { useColorScheme } from 'react-native';

const light = {
  background: '#F4F5F2', card: '#FFFFFF', field: '#EDEFEA', border: '#D9DDD4',
  text: '#1B211C', textMuted: '#5A645C',
  accent: '#1F6B45', onAccent: '#FFFFFF', track: '#E1E5DD',
  danger: '#B3261E', warningBackground: '#FBEFD5', warningText: '#6B4700',
  protein: '#2F6FB5', carbs: '#A8660A', fat: '#A3476F',
};

const dark: typeof light = {
  background: '#111512', card: '#1C221D', field: '#29312B', border: '#38423A',
  text: '#EEF2EC', textMuted: '#A6B1A8',
  accent: '#74C99A', onAccent: '#0B2416', track: '#333C35',
  danger: '#FF9C93', warningBackground: '#40310F', warningText: '#F6D48D',
  protein: '#5B9BDD', carbs: '#C98A2E', fat: '#CF719E',
};

export type Colors = typeof light;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const radius = { sm: 10, md: 16, pill: 999 } as const;
/** Apple's minimum comfortable touch size. */
export const MIN_TOUCH = 44;

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? dark : light;
}
