import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { through, Txt } from './kit';
import { MAX_WIDTH, MIC_RISE, TAB_BAR, useColors } from './theme';

interface Message { text: string; action?: { label: string; run: () => void }; error?: boolean }
const Ctx = createContext<{ show: (m: Message) => void; hide: () => void; message: Message | null } | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<Message | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const hide = useCallback(() => {
    clearTimeout(timer.current);
    setMessage(null);
  }, []);
  const show = useCallback((m: Message) => {
    clearTimeout(timer.current);
    setMessage(m);
    timer.current = setTimeout(() => setMessage(null), m.action || m.error ? 7000 : 2500);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const value = useMemo(() => ({ show, hide, message }), [show, hide, message]);
  return <Ctx value={value}>{children}</Ctx>;
}
export const useToast = () => use(Ctx)!;

/** At the bottom above the mic, or at the top while a sheet has its buttons there. */
export function Toast({ top = false }: { top?: boolean }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { message, hide } = useToast();
  if (!message) return null;
  const back = message.error ? c.mic : c.ink;
  const front = message.error ? '#fff' : c.bg;
  return (
    <View style={[through, { position: 'absolute', left: 16, right: 16, ...(top ? { top: insets.top + 8 } : { bottom: insets.bottom + TAB_BAR + MIC_RISE + 14 }), alignItems: 'center' }]}>
      <View
        accessibilityLiveRegion="polite" role={message.error ? 'alert' : 'status'}
        style={{ width: '100%', maxWidth: MAX_WIDTH - 32, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingLeft: 16, paddingRight: 6, backgroundColor: back, borderWidth: message.error ? 2 : 0, borderColor: '#fff' }}
      >
        <Txt style={{ flex: 1, paddingVertical: 8, color: front }}>{message.text}</Txt>
        {message.action && (
          <Pressable
            accessibilityRole="button" onPress={() => { hide(); message.action!.run(); }}
            style={{ minHeight: 48, minWidth: 48, justifyContent: 'center', paddingHorizontal: 12 }}
          >
            <Txt kind="b" style={{ color: front, textDecorationLine: 'underline' }}>{message.action.label}</Txt>
          </Pressable>
        )}
      </View>
    </View>
  );
}
