import { useRouter } from 'expo-router';
import { memo, useCallback, useMemo } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { activeOn, addDays, isChanged, mlOn, planOn, totalMlOn, weekday, type Id } from '@/domain';
import type { Strings } from '@/i18n';
import { stepDay } from '@/ui/changes';
import { dayMonth, litres, qty } from '@/ui/format';
import { Head } from '@/ui/Head';
import { Arrows, Btn, dayWord, Page, Stepper, Txt } from '@/ui/kit';
import { useLedger } from '@/ui/ledger';
import { useSheets } from '@/ui/sheetState';
import { F, MIC_RISE, TAB_BAR, useColors } from '@/ui/theme';

export default function Today() {
  const { ledger, today, t, run, backupDue } = useLedger();
  const { viewDate: date, setViewDate, open } = useSheets();
  const router = useRouter();
  const rows = useMemo(() => activeOn(ledger, date)
    .map((x) => ({ id: x.id, name: x.name, house: x.house, ml: mlOn(ledger, x.id, date), usual: planOn(ledger, x.id, date)!.usualMl, changed: isChanged(ledger, x.id, date) }))
    .filter((x) => x.usual > 0 || x.ml > 0), [ledger, date]); // usual 0 = the break before a restart
  const step = useCallback((id: Id, by: number) => void run(
    stepDay(id, date, by),
    (l) => `${l.customers.find((x) => x.id === id)?.name}: ${qty(mlOn(l, id, date), t)}`,
  ), [run, date, t]);
  const show = useCallback((id: Id) => router.navigate({ pathname: '/customer/[id]', params: { id, day: date } }), [router, date]);

  const top = (
    <View>
      <Head>
        <Txt style={{ color: '#fff' }}>{t.weekdays[weekday(date)]}, {dayMonth(date, t)}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: 10 }}>
          <Txt kind="big" style={{ color: '#fff' }}>{litres(totalMlOn(ledger, date))} <Txt kind="h2" style={{ color: '#fff' }}>{t.litre}</Txt></Txt>
          <Txt style={{ color: '#fff', paddingBottom: 10 }}>{t.houses(rows.length)}, {t.changes(rows.filter((x) => x.changed).length)}</Txt>
        </View>
      </Head>
      <View style={{ paddingHorizontal: 16 }}>
        {ledger.customers.length === 0 ? (
          <View style={{ gap: 14, paddingTop: 20 }}>
            <Txt kind="h2" accessibilityRole="header" style={{ textAlign: 'center' }}>{t.welcome}</Txt>
            <Txt style={{ textAlign: 'center' }}>{t.emptyText}</Txt>
            <Btn label={`+ ${t.addFirst}`} tone="go" style={{ minHeight: 64 }} onPress={() => open({ k: 'edit', id: null })} />
          </View>
        ) : (
          <>
            {backupDue && <Btn label={t.backupOld} tone="danger" onPress={() => router.navigate('/settings')} style={{ marginBottom: 6 }} />}
            <Arrows
              label={dayWord(date, today, t)} prevLabel={t.prevDay} nextLabel={t.nextDay}
              prev={() => setViewDate(addDays(date, -1))} next={date <= today ? () => setViewDate(addDays(date, 1)) : null}
            />
            {!rows.length && <Txt style={{ textAlign: 'center', paddingVertical: 24 }}>{t.noneActive}</Txt>}
          </>
        )}
      </View>
    </View>
  );
  return (
    <Page>
      <FlatList
        data={rows} keyExtractor={(x) => x.id} ListHeaderComponent={top} contentContainerStyle={{ paddingBottom: TAB_BAR + MIC_RISE + 90 }}
        renderItem={({ item }) => <Row {...item} t={t} step={step} show={show} />}
      />
    </Page>
  );
}

const Row = memo(function Row({ id, name, house, ml, usual, changed, t, step, show }: {
  id: Id; name: string; house: string; ml: number; usual: number; changed: boolean; t: Strings; step: (id: Id, by: number) => void; show: (id: Id) => void;
}) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderColor: c.line }}>
      <Pressable accessibilityRole="button" onPress={() => show(id)} style={{ flexGrow: 1, flexShrink: 1, flexBasis: 130, minHeight: 50, justifyContent: 'center' }}>
        <Txt kind="b" style={{ fontSize: 18 }}>{name}</Txt>
        <Txt kind="small" style={changed && { color: c.red, fontFamily: F.b }}>{t.house} {house || '–'} · {changed && ml === 0 ? `${t.noneD} · ` : ''}{t.usual} {qty(usual, t)}</Txt>
      </Pressable>
      <Stepper value={qty(ml, t)} changed={changed} lessLabel={t.lessMilk(name)} moreLabel={t.moreMilk(name)} onLess={() => step(id, -500)} onMore={() => step(id, 500)} />
    </View>
  );
});
