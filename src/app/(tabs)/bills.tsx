import { useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { addMonths, firstDay, lastDay, monthBill, monthOf, type MonthKey } from '@/domain';
import { monthYear, qty, rupees, signed } from '@/ui/format';
import { Head } from '@/ui/Head';
import { Arrows, Page, Txt } from '@/ui/kit';
import { useLedger } from '@/ui/ledger';
import { useSheets } from '@/ui/sheetState';
import { MIC_RISE, TAB_BAR, useColors } from '@/ui/theme';

export default function Bills() {
  const { ledger, today, t } = useLedger();
  const { open } = useSheets();
  const c = useColors();
  const [picked, setPicked] = useState<MonthKey | null>(null); // null = this month, also after the month changes
  const now = monthOf(today);
  const month = picked ?? now;
  const go = (n: number) => { const m = addMonths(month, n); setPicked(m === now ? null : m); };
  const bills = useMemo(() => ledger.customers
    .map((x) => ({ x, b: monthBill(ledger, x.id, month, today) }))
    // Not started yet, or stopped in an earlier month: listed only while money is open or moved.
    .filter(({ x, b }) => (x.startDate <= lastDay(month) && (!x.endDate || x.endDate >= firstDay(month))) || b.duePaise !== 0 || b.paidPaise !== 0), [ledger, month, today]);
  const total = bills.reduce((sum, { b }) => sum + Math.max(0, b.duePaise), 0);
  return (
    <Page>
      <FlatList
        data={bills} keyExtractor={({ x }) => x.id} contentContainerStyle={{ paddingBottom: TAB_BAR + MIC_RISE + 90 }}
        ListHeaderComponent={(
          <View>
            <Head>
              <Txt style={{ color: '#fff' }}>{t.left}, {monthYear(month, t)}</Txt>
              <Txt kind="big" adjustsFontSizeToFit numberOfLines={1} style={{ color: '#fff' }}>{rupees(total)}</Txt>
            </Head>
            <View style={{ paddingHorizontal: 16 }}>
              <Arrows label={monthYear(month, t)} prevLabel={t.prevMonth} nextLabel={t.nextMonth} prev={() => go(-1)} next={month < now ? () => go(1) : null} />
              {!bills.length && <Txt style={{ textAlign: 'center', paddingVertical: 24 }}>{t.noBills}</Txt>}
            </View>
          </View>
        )}
        renderItem={({ item: { x, b } }) => (
          <Pressable
            accessibilityRole="button" accessibilityLabel={`${x.name}, ${b.duePaise < 0 ? t.adv : t.due} ${rupees(b.duePaise)}`} onPress={() => open({ k: 'bill', id: x.id, month })}
            style={({ pressed }) => ({ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginHorizontal: 16, paddingVertical: 9, borderBottomWidth: 1, borderColor: c.line, opacity: pressed ? 0.6 : 1 })}
          >
            <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 150 }}>
              <Txt kind="b" style={{ fontSize: 18 }}>{x.name}</Txt>
              <Txt kind="small">{qty(b.ml, t)} · {t.paid} {rupees(b.paidPaise)}</Txt>
            </View>
            <View style={{ minHeight: 48, justifyContent: 'center', borderRadius: 12, paddingHorizontal: 14, backgroundColor: c.soft }}><Txt kind="b" style={{ color: c.link }}>{signed(b.duePaise)}</Txt></View>
          </Pressable>
        )}
      />
    </Page>
  );
}
