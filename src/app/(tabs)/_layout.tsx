import { usePathname, useRouter } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, through, Txt } from '@/ui/kit';
import { useLedger } from '@/ui/ledger';
import { useSheets } from '@/ui/sheetState';
import { F, MAX_WIDTH, MIC_RISE, TAB_BAR, useColors } from '@/ui/theme';

export default function TabsLayout() {
  return (
    <Tabs backBehavior="history" screenOptions={{ headerShown: false }} tabBar={() => <Bar />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="customers" />
      <Tabs.Screen name="bills" />
      <Tabs.Screen name="customer/[id]" />
      <Tabs.Screen name="settings" />
    </Tabs>
  );
}

function Bar() {
  const c = useColors();
  const { t, today } = useLedger();
  const { open, setViewDate } = useSheets();
  const router = useRouter();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const tab = (href: '/' | '/customers' | '/bills', label: string, on: boolean) => (
    <Pressable
      accessibilityRole="tab" accessibilityState={{ selected: on }}
      onPress={() => { if (href === '/') setViewDate(today); router.navigate(href); }}
      style={{ flex: 1, minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.soft : 'transparent' }}
    >
      <Txt maxFontSizeMultiplier={1.3} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: on ? F.b : F.m, color: on ? c.link : c.dim }}>{label}</Txt>
    </Pressable>
  );
  // The bar's own area includes the raised half of the mic: Android ignores touches outside a parent's edges.
  return (
    <View style={[through, { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' }]}>
      <View style={[through, { width: '100%', maxWidth: MAX_WIDTH, paddingTop: MIC_RISE - 6 }]}>
        <View role="tablist" style={{ flexDirection: 'row', minHeight: TAB_BAR, paddingHorizontal: 8, paddingTop: 6, paddingBottom: 6 + insets.bottom, backgroundColor: c.bg, borderTopWidth: 1, borderColor: c.line }}>
          {tab('/', t.today, path === '/')}
          {tab('/customers', t.cust, path.startsWith('/customer'))}
          <View style={{ width: 104 }} />
          {tab('/bills', t.bills, path === '/bills')}
        </View>
        {/* Same columns as the bar, so the mic stands exactly over the gap. */}
        <View style={[through, { position: 'absolute', top: 0, left: 8, right: 8, flexDirection: 'row' }]}>
          <View style={{ flex: 2, pointerEvents: 'none' }} />
          <View style={[through, { width: 104, alignItems: 'center' }]}>
            <Pressable
              accessibilityRole="button" accessibilityLabel={t.say} onPress={() => open({ k: 'voice' })}
              style={({ pressed }) => ({ width: 92, height: 92, borderRadius: 46, borderWidth: 6, borderColor: c.bg, backgroundColor: c.mic, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.9 : 1 })}
            >
              <Icon name="mic" size={42} />
            </Pressable>
          </View>
          <View style={{ flex: 1, pointerEvents: 'none' }} />
        </View>
      </View>
    </View>
  );
}
