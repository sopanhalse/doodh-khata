import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { LANGS } from '@/i18n';
import { Icon, Txt, Wave } from './kit';
import { useLedger } from './ledger';
import { F, useColors } from './theme';

/** Blue milk-packet header. back = the page to go up to; without it the app name is shown. */
export function Head({ children, back }: { children: ReactNode; back?: { label: string; go: () => void } }) {
  const c = useColors();
  const router = useRouter();
  const { lang, t, setLang } = useLedger();
  return (
    <View style={{ backgroundColor: c.blue }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 10 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <View style={{ flexGrow: 1 }}>
            {back ? (
              <Pressable accessibilityRole="button" onPress={back.go} style={{ minHeight: 48, justifyContent: 'center' }}><Txt style={{ color: '#fff' }}>‹ {back.label}</Txt></Pressable>
            ) : <Txt kind="b" style={{ color: '#fff' }}>{t.brand}</Txt>}
          </View>
          <View style={{ flexDirection: 'row', borderRadius: 12, backgroundColor: '#00000033' }}>
            {LANGS.map((l) => {
              const on = l.lang === lang;
              return (
                <Pressable
                  key={l.lang} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => { if (!on) void setLang(l.lang); }}
                  style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, backgroundColor: on ? '#fff' : 'transparent' }}
                >
                  <Txt maxFontSizeMultiplier={1.4} style={{ color: on ? '#1450b8' : '#fff', fontFamily: on ? F.b : F.r }}>{l.label}</Txt>
                </Pressable>
              );
            })}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t.settings} onPress={() => router.navigate('/settings')} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="gear" size={28} />
          </Pressable>
        </View>
        <View style={{ marginTop: 6 }}>{children}</View>
      </View>
      <View style={{ height: 6 }} />
      <Wave />
    </View>
  );
}
