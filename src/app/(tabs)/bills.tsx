import { useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { addMonths, billStatus, firstDay, lastDay, monthBill, monthOf, openingMonth, type MonthKey } from '@/domain';
import { monthYear, owes, qty, rupees } from '@/ui/format';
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
    .map((x) => {
      const b = monthBill(ledger, x.id, month, today);
      return { x, b, s: billStatus(ledger, b, today) };
    })
    .filter(({ x, b }) => {
      if (b.paidPaise !== 0) return true;
      if (month < openingMonth(x, today)) return false; // not a customer yet
      const active = x.startDate <= lastDay(month) && (!x.endDate || x.endDate >= firstDay(month));
      return active || b.duePaise !== 0; // stopped earlier or not started: only while money is open
    }), [ledger, month, today]);
  const total = bills.reduce((sum, { s }) => sum + s.remainingPaise, 0); // what is still open today, not at the month's end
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
        renderItem={({ item: { x, b, s } }) => {
          // An advance is shown only while nothing has happened since; afterwards the bill is simply settled.
          const still = s.laterPaidPaise > 0 ? s.remainingPaise : b.duePaise;
          return (
          <Pressable
            accessibilityRole="button" accessibilityLabel={`${x.name}, ${owes(still, t)} ${rupees(still)}`} onPress={() => open({ k: 'bill', id: x.id, month })}
            style={({ pressed }) => ({ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginHorizontal: 16, paddingVertical: 9, borderBottomWidth: 1, borderColor: c.line, opacity: pressed ? 0.6 : 1 })}
          >
            <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 130 }}>
              <Txt kind="b" style={{ fontSize: 18 }}>{x.name}</Txt>
              <Txt kind="small">{qty(b.ml, t)} · {t.paid} {rupees(b.paidPaise)}{s.laterPaidPaise > 0 ? ` · ${t.laterPaid} ${rupees(s.laterPaidPaise)}` : ''}</Txt>
            </View>
            <View style={{ minHeight: 52, justifyContent: 'center', alignItems: 'flex-end', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: c.soft }}>
              {still !== 0 && <Txt kind="b" style={{ color: c.link }}>{rupees(still)}</Txt>}
              <Txt kind="small">{owes(still, t)}</Txt>
            </View>
          </Pressable>
          );
        }}
      />
    </Page>
  );
}
