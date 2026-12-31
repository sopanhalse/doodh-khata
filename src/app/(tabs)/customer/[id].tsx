import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { addDays, addMonths, balancePaise, isChanged, mlOn, monthOf, planOn, type Customer, type DateKey } from '@/domain';
import { addPayment, currentPlan, deletePayment, newId } from '@/ui/changes';
import { dayMonth, litres, monthYear, parseScaled, qty, rupees } from '@/ui/format';
import { Head } from '@/ui/Head';
import { Arrows, Btn, DateField, dayWord, half, Input, MonthGrid, Page, Pair, Txt, useBusy } from '@/ui/kit';
import { useLedger } from '@/ui/ledger';
import { useSheets } from '@/ui/sheetState';
import { MIC_RISE, TAB_BAR, useColors } from '@/ui/theme';

export default function CustomerPage() {
  const { id, day } = useLocalSearchParams<{ id: string; day?: string }>();
  const { ledger } = useLedger();
  const customer = ledger.customers.find((x) => x.id === id);
  if (!customer) return <Redirect href="/customers" />;
  return <Details key={`${id} ${day ?? ''}`} customer={customer} day={day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null} />;
}

function Details({ customer, day }: { customer: Customer; day: DateKey | null }) {
  const { ledger, today, t, run } = useLedger();
  const { open } = useSheets();
  const router = useRouter();
  const c = useColors();
  const { id } = customer;
  const [month, setMonth] = useState(monthOf(day ?? today));
  const [amount, setAmount] = useState('');
  const [paid, setPaid] = useState<DateKey | null>(null); // null = today
  const [badAmount, setBadAmount] = useState(false);
  const [busy, once] = useBusy();
  const balance = balancePaise(ledger, id, today);
  const plan = currentPlan(ledger, customer, today);
  const payments = ledger.payments.filter((p) => p.customerId === id).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const thisMonth = monthOf(today);

  const cell = (k: DateKey) => {
    const p = planOn(ledger, id, k);
    if (!p) return { text: '', look: 'line' as const, disabled: true };
    const ml = mlOn(ledger, id, k);
    const label = `${dayMonth(k, t)}, ${ml ? qty(ml, t) : t.noneD}`;
    if (isChanged(ledger, id, k)) return { text: litres(ml), look: 'mark' as const, label };
    if (k > today || !p.usualMl) return { text: '', look: 'line' as const, label };
    return { text: litres(ml), look: 'soft' as const, label };
  };
  const pay = () => {
    const paise = parseScaled(amount, 100);
    if (!paise || paise > 1_000_000_000) return setBadAmount(true);
    once(async () => {
      if (await run(addPayment({ id: newId(), customerId: id, date: paid ?? today, amountPaise: paise }), `${customer.name}: ${rupees(paise)} ${t.paid}`)) {
        setAmount('');
        setPaid(null);
      }
    });
  };
  return (
    <Page>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: TAB_BAR + MIC_RISE + 90 }}>
          <Head back={{ label: t.cust, go: () => router.navigate('/customers') }}>
            <Txt kind="h1" accessibilityRole="header" style={{ color: '#fff' }}>{customer.name}</Txt>
            <Txt style={{ color: '#fff' }}>{t.house} {customer.house || '–'}{plan ? ` · ${t.usual} ${qty(plan.usualMl, t)} · ${rupees(plan.ratePaisePerLitre)}/${t.lit}` : ''}</Txt>
            {customer.endDate && <Txt kind="b" style={{ color: '#fff' }}>{t.endedOn(dayMonth(customer.endDate, t))}</Txt>}
            {customer.startDate > today && <Txt kind="b" style={{ color: '#fff' }}>{t.startsOn(dayMonth(customer.startDate, t))}</Txt>}
            <Txt kind="big" style={{ color: '#fff' }}>{rupees(balance)} <Txt kind="h2" style={{ color: '#fff', fontSize: 22 }}>{balance < 0 ? t.adv : t.bal}</Txt></Txt>
          </Head>
          <View style={{ paddingHorizontal: 16 }}>
            <Arrows
              label={monthYear(month, t)} prevLabel={t.prevMonth} nextLabel={t.nextMonth}
              prev={month > monthOf(customer.startDate) ? () => setMonth(addMonths(month, -1)) : null}
              next={month < addMonths(thisMonth, 1) ? () => setMonth(addMonths(month, 1)) : null}
            />
            <MonthGrid month={month} t={t} cell={cell} onDay={(date) => open({ k: 'day', id, date })} />

            <View style={{ gap: 8, marginTop: 18 }}>
              <Txt kind="h2" accessibilityRole="header" style={{ fontSize: 22 }}>{t.payments}</Txt>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                <Input
                  style={{ flexGrow: 1, flexShrink: 1, flexBasis: 140, minWidth: 0 }} value={amount} onChangeText={(v) => { setBadAmount(false); setAmount(v); }} error={badAmount}
                  keyboardType="decimal-pad" maxLength={10} placeholder={t.amt} accessibilityLabel={t.amt}
                />
                <Btn label={t.got} tone="go" disabled={busy} onPress={pay} />
              </View>
              {badAmount && <Txt role="alert" style={{ color: c.red }}>{t.badPay}</Txt>}
              {amount !== '' && <DateField label={t.payDate} value={paid ?? today} onChange={setPaid} today={today} min={addDays(today, -366)} max={today} t={t} />}
              {customer.openingPaise !== 0 && <Txt kind="b">{t.openingShort}: {customer.openingPaise < 0 ? `${t.adv} ` : ''}{rupees(customer.openingPaise)}</Txt>}
              {!payments.length && <Txt kind="small">{t.noPayments}</Txt>}
            </View>
            {payments.map((p) => (
              <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, borderColor: c.line, paddingVertical: 4 }}>
                <Txt style={{ flex: 1 }}>{dayWord(p.date, today, t)}</Txt>
                <Txt kind="b">{rupees(p.amountPaise)}</Txt>
                <Btn label="×" hint={`${t.delPay}: ${dayWord(p.date, today, t)}, ${rupees(p.amountPaise)}`} tone="plain" onPress={() => void run(deletePayment(p.id), `${rupees(p.amountPaise)}: ${t.removed}`)}>
                  <Txt style={{ color: c.red, fontSize: 24, lineHeight: 30 }}>×</Txt>
                </Btn>
              </View>
            ))}

            <View style={{ marginTop: 18, gap: 10 }}>
              <Pair>
                <Btn label={t.bill} style={half} onPress={() => open({ k: 'bill', id, month: month > thisMonth ? thisMonth : month })} />
                <Btn label={t.edit} style={half} onPress={() => open({ k: 'edit', id })} />
              </Pair>
              {customer.endDate && <Btn label={t.restart} tone="go" onPress={() => open({ k: 'restart', id })} />}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Page>
  );
}
