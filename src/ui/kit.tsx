import { useRef, useState, type ReactElement, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addDays, addMonths, daysInMonth, firstDay, monthOf, weekday, type DateKey, type MonthKey } from '@/domain';
import type { Strings } from '@/i18n';
import { dayMonth, monthYear } from './format';
import { F, MAX_WIDTH, useColors } from './theme';

const KIND = {
  r: { fontFamily: F.r, fontSize: 17, lineHeight: 26 },
  m: { fontFamily: F.m, fontSize: 17, lineHeight: 26 },
  b: { fontFamily: F.b, fontSize: 17, lineHeight: 26 },
  small: { fontFamily: F.r, fontSize: 14, lineHeight: 21 },
  h2: { fontFamily: F.h, fontSize: 26, lineHeight: 38 },
  h1: { fontFamily: F.h, fontSize: 34, lineHeight: 48 },
  big: { fontFamily: F.h, fontSize: 50, lineHeight: 68 },
} satisfies Record<string, TextStyle>;

/** Lets touches through to what is behind, except on the children. On the web this only works from a StyleSheet. */
export const { through } = StyleSheet.create({ through: { pointerEvents: 'box-none' } });

/** Small text may grow as far as the phone asks; text that is already large grows less, so it stays on the screen. */
export function Txt({ kind = 'r', style, ...rest }: TextProps & { kind?: keyof typeof KIND }) {
  const c = useColors();
  const large = kind === 'big' || kind === 'h1' || kind === 'h2';
  return <Text maxFontSizeMultiplier={large ? 1.3 : 2} {...rest} style={[KIND[kind], { color: kind === 'small' ? c.dim : c.ink }, style]} />;
}

const IMAGES = { mic: require('./img/mic.png'), gear: require('./img/gear.png'), wave: require('./img/wave.png') };
export const Icon = ({ name, size, color = '#fff' }: { name: 'mic' | 'gear'; size: number; color?: string }) => (
  <Image source={IMAGES[name]} tintColor={color} style={{ width: size, height: size }} accessible={false} />
);

export function Btn({ label, onPress, tone = 'soft', disabled, style, children, hint, radio }: {
  label: string; onPress: () => void; tone?: 'soft' | 'go' | 'danger' | 'plain'; disabled?: boolean; style?: StyleProp<ViewStyle>; children?: ReactNode; hint?: string; /** One of a group: is it the chosen one? */ radio?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole={radio === undefined ? 'button' : 'radio'} accessibilityLabel={hint ?? label} accessibilityState={{ disabled: !!disabled, checked: radio }} aria-checked={radio} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [
        { minHeight: 52, minWidth: 48, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: tone === 'go' ? c.blue : tone === 'plain' ? 'transparent' : c.soft, opacity: disabled ? 0.45 : pressed ? 0.7 : 1 },
        style,
      ]}
    >
      {children ?? <Txt kind="b" style={{ textAlign: 'center', color: tone === 'go' ? '#fff' : tone === 'danger' ? c.red : c.link }}>{label}</Txt>}
    </Pressable>
  );
}

/** note = what the microphone made of it, shown under the field it belongs to. */
export function Field({ label, error, mic, note, ...input }: TextInputProps & {
  label: string; error?: boolean; mic?: { on: boolean; label: string; press: () => void }; note?: ReactNode;
}) {
  const c = useColors();
  return (
    <View style={{ gap: 3 }}>
      <Txt kind="m">{label}</Txt>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Input accessibilityLabel={label} error={error} style={{ flex: 1 }} {...input} />
        {mic && (
          <Pressable
            accessibilityRole="button" accessibilityLabel={mic.label} accessibilityState={{ selected: mic.on }} onPress={mic.press}
            style={({ pressed }) => ({ width: 52, minHeight: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', backgroundColor: mic.on ? c.mic : c.soft, opacity: pressed ? 0.7 : 1 })}
          >
            <Icon name="mic" size={26} color={mic.on ? '#fff' : c.red} />
          </Pressable>
        )}
      </View>
      {note}
    </View>
  );
}
export function Input({ error, style, ...rest }: TextInputProps & { error?: boolean }) {
  const c = useColors();
  return (
    <TextInput
      placeholderTextColor={c.dim} maxFontSizeMultiplier={2} selectionColor={c.link} {...rest}
      style={[{ minWidth: 0, minHeight: 52, borderRadius: 12, borderWidth: 2, borderColor: error ? c.red : c.line, backgroundColor: c.bg, color: c.ink, paddingHorizontal: 12, paddingVertical: 8, fontFamily: F.r, fontSize: 17 }, style]}
    />
  );
}

/** Blue strip behind the status bar: the page scrolls, but the clock and battery stay readable. */
export function Page({ children }: { children: ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <View style={{ height: insets.top, backgroundColor: c.blue }} />
      <View style={{ flex: 1, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', backgroundColor: c.bg }}>{children}</View>
    </View>
  );
}
export function Wave() {
  const c = useColors();
  return <Image source={IMAGES.wave} tintColor={c.bg} resizeMode="stretch" accessible={false} style={{ width: '100%', height: 30, marginBottom: -1 }} />;
}

export function Arrows({ label, prev, next, prevLabel, nextLabel }: {
  label: string; prev: (() => void) | null; next: (() => void) | null; prevLabel: string; nextLabel: string;
}) {
  const c = useColors();
  const arrow = (sign: string, hint: string, go: (() => void) | null) => (
    <Btn label={sign} hint={hint} disabled={!go} onPress={() => go?.()} style={{ width: 52 }}>
      <Txt kind="h1" style={{ color: c.link, lineHeight: 38 }} maxFontSizeMultiplier={1.1}>{sign}</Txt>
    </Btn>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
      {arrow('‹', prevLabel, prev)}
      <Txt kind="h2" accessibilityRole="header" accessibilityLiveRegion="polite" style={{ flex: 1, fontSize: 22, lineHeight: 32, textAlign: 'center' }}>{label}</Txt>
      {arrow('›', nextLabel, next)}
    </View>
  );
}

export function dayWord(k: DateKey, today: DateKey, t: Strings): string {
  if (k === today) return t.today;
  if (k === addDays(today, 1)) return t.tom;
  if (k === addDays(today, -1)) return t.yest;
  return dayMonth(k, t) + (k.slice(0, 4) === today.slice(0, 4) ? '' : ` ${k.slice(0, 4)}`);
}

export interface Cell { text?: string; look: 'soft' | 'line' | 'mark'; disabled?: boolean; label?: string }
export function MonthGrid({ month, t, cell, onDay }: { month: MonthKey; t: Strings; cell: (k: DateKey) => Cell; onDay: (k: DateKey) => void }) {
  const c = useColors();
  const first = firstDay(month);
  const box: ViewStyle = { width: `${100 / 7}%`, padding: 1.5 };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -10 }}>
      {t.days.map((d, i) => <View key={`h${i}`} style={box} accessible={false}><Txt kind="small" maxFontSizeMultiplier={1.3} style={{ textAlign: 'center' }}>{d}</Txt></View>)}
      {Array.from({ length: weekday(first) }, (_, i) => <View key={`e${i}`} style={box} />)}
      {Array.from({ length: daysInMonth(month) }, (_, i) => {
        const k = addDays(first, i);
        const x = cell(k);
        const front = x.look === 'mark' ? '#fff' : undefined;
        return (
          <View key={k} style={box}>
            <Pressable
              accessibilityRole="button" accessibilityLabel={x.label ?? dayMonth(k, t)} accessibilityState={{ disabled: !!x.disabled, selected: x.look === 'mark' }}
              disabled={x.disabled} onPress={() => onDay(k)}
              style={({ pressed }) => ({ minHeight: 54, borderRadius: 9, alignItems: 'center', justifyContent: 'center', opacity: x.disabled ? 0.45 : pressed ? 0.6 : 1, borderWidth: 1, borderColor: x.look === 'line' ? c.line : 'transparent', backgroundColor: x.look === 'mark' ? c.mic : x.look === 'soft' ? c.soft : 'transparent' })}
            >
              <Txt kind="small" maxFontSizeMultiplier={1.3} style={{ fontSize: x.text === undefined ? 17 : 13, lineHeight: x.text === undefined ? 24 : 18, color: front ?? (x.text === undefined ? c.ink : c.dim) }}>{i + 1}</Txt>
              {x.text !== undefined && <Txt maxFontSizeMultiplier={1.3} style={{ lineHeight: 23, color: front ?? c.ink }}>{x.text || ' '}</Txt>}
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

/** A button with the date on it; tapping opens a month to choose from. */
export function DateField({ label, value, onChange, today, min, max, blocked, t }: {
  label: string; value: DateKey; onChange: (k: DateKey) => void; today: DateKey; min?: DateKey; max: DateKey; blocked?: (k: DateKey) => boolean; t: Strings;
}) {
  const [month, setMonth] = useState<MonthKey | null>(null);
  const c = useColors();
  const word = dayWord(value, today, t);
  return (
    <View style={{ gap: 3 }}>
      <Txt kind="m">{label}</Txt>
      <Btn label={word} hint={`${label}: ${word}`} onPress={() => setMonth(month ? null : monthOf(value))}>
        <Txt kind="b" style={{ color: c.link }}>{word} {month ? '▴' : '▾'}</Txt>
      </Btn>
      {month && (
        <View style={{ paddingHorizontal: 10 }}>
          <Arrows
            label={monthYear(month, t)} prevLabel={t.prevMonth} nextLabel={t.nextMonth}
            prev={!min || month > monthOf(min) ? () => setMonth(addMonths(month, -1)) : null}
            next={month < monthOf(max) ? () => setMonth(addMonths(month, 1)) : null}
          />
          <MonthGrid
            month={month} t={t} onDay={(k) => { onChange(k); setMonth(null); }}
            cell={(k) => ({ look: k === value ? 'mark' : 'soft', disabled: k > max || (!!min && k < min) || !!blocked?.(k) })}
          />
        </View>
      )}
    </View>
  );
}

export function Stepper({ value, changed, onLess, onMore, lessLabel, moreLabel }: {
  value: string; changed: boolean; onLess: () => void; onMore: () => void; lessLabel: string; moreLabel: string;
}) {
  const c = useColors();
  const front = changed ? '#fff' : c.link;
  const key = (sign: string, label: string, press: () => void): ReactElement => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={press} style={({ pressed }) => ({ width: 48, minHeight: 50, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.5 : 1 })}>
      <Txt maxFontSizeMultiplier={1.2} style={{ fontSize: 26, lineHeight: 34, color: front }}>{sign}</Txt>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 12, backgroundColor: changed ? c.mic : c.soft }}>
      {key('−', lessLabel, onLess)}
      <Txt kind="b" accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.3} numberOfLines={1} style={{ minWidth: 52, textAlign: 'center', color: changed ? '#fff' : c.ink }}>{value}</Txt>
      {key('+', moreLabel, onMore)}
    </View>
  );
}

/** Buttons side by side that wrap under each other when the text is large. */
export const Pair = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{children}</View>;
export const half: ViewStyle = { flexGrow: 1, flexBasis: '45%', minHeight: 56 };

/** Runs once at a time: a second tap while saving does nothing. */
export function useBusy(): [boolean, (job: () => Promise<unknown>) => void] {
  const [busy, setBusy] = useState(false);
  const running = useRef(false); // state alone is too late for two taps in the same moment
  return [busy, (job) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    void job().finally(() => {
      running.current = false;
      setBusy(false);
    });
  }];
}
