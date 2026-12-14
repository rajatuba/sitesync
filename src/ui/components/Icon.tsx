import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useWindowDimensions, type ColorValue } from 'react-native';

type PlatformSymbols = Exclude<SymbolViewProps['name'], string>;

/** SF Symbols on iOS, Material Symbols on Android. Add new icons here, never in a screen. */
const SYMBOLS = {
  add: { ios: 'plus', android: 'add', web: 'add' },
  alert: { ios: 'exclamationmark.circle', android: 'error', web: 'error' },
  calendar: { ios: 'calendar', android: 'calendar_today', web: 'calendar_today' },
  camera: { ios: 'camera', android: 'photo_camera', web: 'photo_camera' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  chevronDown: { ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' },
  chevronRight: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  chevronUp: { ios: 'chevron.up', android: 'keyboard_arrow_up', web: 'keyboard_arrow_up' },
  clock: { ios: 'clock', android: 'schedule', web: 'schedule' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  delete: { ios: 'trash', android: 'delete', web: 'delete' },
  edit: { ios: 'pencil', android: 'edit', web: 'edit' },
  filter: { ios: 'line.3.horizontal.decrease', android: 'filter_list', web: 'filter_list' },
  flaky: { ios: 'wifi.exclamationmark', android: 'wifi_tethering_error', web: 'wifi_tethering_error' },
  offline: { ios: 'wifi.slash', android: 'wifi_off', web: 'wifi_off' },
  online: { ios: 'wifi', android: 'wifi', web: 'wifi' },
  photo: { ios: 'photo', android: 'image', web: 'image' },
  radioOff: { ios: 'circle', android: 'radio_button_unchecked', web: 'radio_button_unchecked' },
  radioOn: { ios: 'largecircle.fill.circle', android: 'radio_button_checked', web: 'radio_button_checked' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  swap: { ios: 'arrow.left.arrow.right', android: 'swap_horiz', web: 'swap_horiz' },
  sync: { ios: 'arrow.triangle.2.circlepath', android: 'sync', web: 'sync' },
} as const satisfies Record<string, PlatformSymbols>;

export type IconName = keyof typeof SYMBOLS;

interface Props {
  name: IconName;
  color: ColorValue;
  size?: number;
}

/** Always decorative: whatever it sits in must carry the label. Doesn't grow with the system font. */
export function Icon({ name, color, size = 24 }: Props) {
  const { fontScale } = useWindowDimensions();
  // Outside iOS the symbol is a text glyph that grows with the system font, which is undone here.
  const symbolSize = process.env.EXPO_OS === 'ios' ? size : size / fontScale;
  return (
    <SymbolView
      aria-hidden
      name={SYMBOLS[name]}
      size={symbolSize}
      tintColor={color}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    />
  );
}
