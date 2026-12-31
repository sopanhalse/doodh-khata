import { Baloo2_700Bold } from '@expo-google-fonts/baloo-2/700Bold';
import { Mukta_400Regular } from '@expo-google-fonts/mukta/400Regular';
import { Mukta_600SemiBold } from '@expo-google-fonts/mukta/600SemiBold';
import { Mukta_700Bold } from '@expo-google-fonts/mukta/700Bold';
import { useFonts } from 'expo-font';
import { Slot } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { chooseLanguage, LANGS, strings } from '@/i18n';
import { Btn, Icon, Page, Txt, Wave } from '@/ui/kit';
import { LedgerProvider, useLedger } from '@/ui/ledger';
import { Sheets } from '@/ui/Sheets';
import { SheetProvider, useSheets } from '@/ui/sheetState';
import { useColors } from '@/ui/theme';
import { Toast, ToastProvider } from '@/ui/toast';

export default function RootLayout() {
  const [loaded, error] = useFonts({ Baloo2_700Bold, Mukta_400Regular, Mukta_600SemiBold, Mukta_700Bold });
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <ToastProvider>
        <LedgerProvider>
          <SheetProvider>{loaded || error ? <Gate /> : <Waiting />}</SheetProvider>
        </LedgerProvider>
      </ToastProvider>
    </SafeAreaProvider>
  );
}

function Waiting() {
  const c = useColors();
  return <View style={{ flex: 1, backgroundColor: c.blue, justifyContent: 'center' }}><ActivityIndicator size="large" color="#fff" /></View>;
}

function Gate() {
  const { status, lang } = useLedger();
  const { sheet } = useSheets();
  if (status === 'loading') return <Waiting />;
  if (status === 'failed') return <Failed />;
  if (!lang) return <><ChooseLanguage /><Toast /></>;
  return (
    <View style={{ flex: 1 }}>
      {/* A screen reader must not wander behind an open sheet. */}
      <View style={{ flex: 1 }} aria-hidden={!!sheet} importantForAccessibility={sheet ? 'no-hide-descendants' : 'auto'}><Slot /></View>
      <Sheets />
      <Toast top={!!sheet} />
    </View>
  );
}

function Failed() {
  const { lang, retry } = useLedger();
  const langs = lang ? [lang] : (['mr', 'hi'] as const);
  return (
    <Page>
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16 }}>
        {langs.map((l) => <Txt key={l} kind="h2" role="alert" style={{ textAlign: 'center' }}>{strings[l].loadFail}</Txt>)}
        <Btn label={langs.map((l) => strings[l].retry).join(' / ')} tone="go" onPress={retry} />
      </View>
    </Page>
  );
}

function ChooseLanguage() {
  const c = useColors();
  const { setLang } = useLedger();
  return (
    <Page>
      <View style={{ backgroundColor: c.blue }}>
        <View style={{ alignItems: 'center', paddingTop: 48, paddingBottom: 20, gap: 12 }}>
          <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: c.mic, alignItems: 'center', justifyContent: 'center' }}><Icon name="mic" size={50} /></View>
          <Txt kind="big" style={{ color: '#fff' }}>{strings.mr.brand}</Txt>
        </View>
        <Wave />
      </View>
      <View style={{ padding: 24, gap: 14 }}>
        <Txt kind="b" accessibilityRole="header" style={{ textAlign: 'center' }}>{chooseLanguage}</Txt>
        {LANGS.map((l) => (
          <Btn key={l.lang} label={l.label} tone="go" onPress={() => void setLang(l.lang)} style={{ minHeight: 72 }}><Txt kind="h2" style={{ color: '#fff' }}>{l.label}</Txt></Btn>
        ))}
      </View>
    </Page>
  );
}
