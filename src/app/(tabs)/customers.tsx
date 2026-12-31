import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { balancePaise, type Customer } from '@/domain';
import { currentPlan } from '@/ui/changes';
import { dayMonth, owes, qty, rupees } from '@/ui/format';
import { Head } from '@/ui/Head';
import { Btn, Input, Page, Txt } from '@/ui/kit';
import { useLedger } from '@/ui/ledger';
import { useSheets } from '@/ui/sheetState';
import { MIC_RISE, TAB_BAR, useColors } from '@/ui/theme';

export default function Customers() {
  const { ledger, today, t } = useLedger();
  const { open } = useSheets();
  const router = useRouter();
  const c = useColors();
  const [find, setFind] = useState('');
  const items = useMemo(() => {
    const q = find.trim().toLowerCase();
    const found = ledger.customers.filter((x) => !q || `${x.name} ${x.alias} ${x.house}`.toLowerCase().includes(q));
    const ended = found.filter((x) => x.endDate);
    return [...found.filter((x) => !x.endDate), ...(ended.length ? ['ended' as const, ...ended] : [])];
  }, [ledger.customers, find]);

  const row = (x: Customer) => {
    const plan = currentPlan(ledger, x, today);
    const balance = balancePaise(ledger, x.id, today);
    const note = x.endDate ? t.endedOn(dayMonth(x.endDate, t))
      : `${x.startDate > today ? `${t.startsOn(dayMonth(x.startDate, t))} · ` : ''}${plan ? `${qty(plan.usualMl, t)} · ${rupees(plan.ratePaisePerLitre)}` : ''}`;
    return (
      <Pressable
        accessibilityRole="button" onPress={() => router.navigate({ pathname: '/customer/[id]', params: { id: x.id } })}
        style={({ pressed }) => ({ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, marginHorizontal: 16, minHeight: 64, paddingVertical: 9, borderBottomWidth: 1, borderColor: c.line, opacity: pressed ? 0.6 : 1 })}
      >
        <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 130 }}>
          <Txt kind="b" style={{ fontSize: 18 }}>{x.name}</Txt>
          <Txt kind="small">{t.house} {x.house || '–'} · {note}</Txt>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Txt kind="b">{rupees(balance)}</Txt>
          <Txt kind="small">{owes(balance, t)}</Txt>
        </View>
      </Pressable>
    );
  };
  return (
    <Page>
      <FlatList
        data={items} keyExtractor={(x) => (x === 'ended' ? x : x.id)} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: TAB_BAR + MIC_RISE + 90 }}
        ListHeaderComponent={(
          <View>
            <Head>
              <Txt kind="h1" accessibilityRole="header" style={{ color: '#fff' }}>{t.cust}</Txt>
              <Txt style={{ color: '#fff' }}>{t.houses(ledger.customers.filter((x) => !x.endDate).length)}</Txt>
            </Head>
            <View style={{ paddingHorizontal: 16, gap: 8, paddingVertical: 8 }}>
              <Btn label={`+ ${t.add}`} tone="go" onPress={() => open({ k: 'edit', id: null })} />
              {ledger.customers.length > 0 && <Input value={find} onChangeText={setFind} placeholder={t.find} accessibilityLabel={t.find} />}
              {!items.length && <Txt style={{ textAlign: 'center', paddingVertical: 16 }}>{ledger.customers.length ? t.noMatch : t.emptyText}</Txt>}
            </View>
          </View>
        )}
        renderItem={({ item }) => (item === 'ended'
          ? <Txt kind="h2" accessibilityRole="header" style={{ marginHorizontal: 16, marginTop: 24, fontSize: 22 }}>{t.ended}</Txt>
          : row(item))}
      />
    </Page>
  );
}
