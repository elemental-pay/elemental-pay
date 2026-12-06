// Browser host for the Loom primitives used by the Till payment screens.
import { createContext, useContext } from 'react';
import { tokens } from './tokens';

const Palette = createContext(tokens.color);
export function ThemeProvider({ value, children }) {
  return <Palette.Provider value={value.color}>{children}</Palette.Provider>;
}

const justifyValues = { spaceBetween: 'space-between', start: 'flex-start', end: 'flex-end' };
function axis(value) { return value === 'fill' ? '100%' : value === 'hugging' ? 'auto' : value; }
function padding(value) {
  if (typeof value !== 'object') return tokens.spacing[value];
  return ['top','right','bottom','left'].map(side => (tokens.spacing[value[side]] || 0) + 'px').join(' ');
}
function Stack({ vertical, button, width, height, align, justify, gap, padding: inset, background, cornerRadius, label, onPress, disabled, children }) {
  const palette = useContext(Palette);
  const style = {
    display: 'flex', flexDirection: vertical ? 'column' : 'row', alignItems: align, justifyContent: justifyValues[justify] || justify,
    width: axis(width), maxWidth: '100%', minWidth: 0, minHeight: axis(height), gap: tokens.spacing[gap],
    padding: padding(inset), background: palette[background], borderRadius: tokens.radius[cornerRadius],
  };
  return button ? <button type="button" aria-label={label} onClick={onPress} disabled={disabled} style={style}>{children}</button> :
    <div style={style}>{children}</div>;
}
export const HStack = props => <Stack {...props} />;
export const VStack = props => <Stack vertical {...props} />;
export const Pressable = props => <Stack button {...props} />;

export function Text({ typography, color = 'textPrimary', align, children }) {
  const type = tokens.typography[typography];
  return <span data-type={typography} style={{ ...type, lineHeight: type.lineHeight + 'px', textAlign: align,
    color: useContext(Palette)[color], fontFamily: type.fontFamily === 'IBM Plex Mono' ? 'Till Mono, monospace' : 'var(--sans)' }}>{children}</span>;
}
const paths = {
  layers: 'm2 8 10-5 10 5-10 5z M2 12l10 5 10-5 M2 16l10 5 10-5',
  close: 'M6 6l12 12M18 6 6 18', share: 'M12 15V2m-4 4 4-4 4 4M8 9H5v12h14V9h-3',
  'chevron-down':'m6 9 6 6 6-6', 'chevron-up':'m6 15 6-6 6 6', 'chevron-right':'m9 6 6 6-6 6',
  shield:'M12 2l8 3v6c0 5-4 9-8 11-4-2-8-6-8-11V5z',
  'shield-check':'M12 2l8 3v6c0 5-4 9-8 11-4-2-8-6-8-11V5z M8 11l3 3 5-6',
  'circle-help':'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3 M12 17v.2',
  'payment-confirmed':'m2 13 7 7L22 4', dot:'M12 12h.01',
};
export function Icon({ name, size, color = 'textPrimary' }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={useContext(Palette)[color]}
    strokeWidth={name === 'dot' ? 22 : name === 'payment-confirmed' ? .85 : 1.7} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
    <path d={paths[name]} />
  </svg>;
}
