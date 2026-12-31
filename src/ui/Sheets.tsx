import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addDays, balancePaise, billStatus, isChanged, mlOn, monthBill, planOn, toKey, type Customer, type DateKey, type Ledger, type MonthKey } from '@/domain';
import { sendBackup } from './backup';
import { addCustomer, currentPlan, editCustomer, endCustomer, hasHistory, isBreak, MAX_ML, maxDate, newId, nextChange, removeCustomer, replaceAll, restartCustomer, setDay, stepDay, type Op } from './changes';
import { billLines, billText, dayMonth, litres, monthYear, owes, parsePhone, parseScaled, qty, rupees } from './format';
import { Btn, DateField, dayWord, Field, half, Pair, Stepper, through, Txt, useBusy } from './kit';
import { useLedger } from './ledger';
import { useSheets } from './sheetState';
import { MAX_WIDTH, useColors } from './theme';
import { useSpeech } from '@/voice/useSpeech';
import { dictate, type DictatedField } from './dictation';
import type { SpeechError } from './speechTypes';
import { useToast } from './toast';
import { VoiceSheet } from './VoiceSheet';

/** Drawn over everything, but under the toast, so "undo" can be reached while a sheet is open. */
export function Sheets() {
  const { sheet, close } = useSheets();
  const { ledger } = useLedger();
  const id = sheet && 'id' in sheet ? sheet.id : null;
  const customer = ledger.customers.find((c) => c.id === id) ?? null;
  const gone = !!id && !customer;
  useEffect(() => { if (gone) close(); }, [gone, close]);
  if (!sheet || gone) return null;
  switch (sheet.k) {
    case 'voice': return <Frame><VoiceSheet /></Frame>;
    case 'edit': return <Frame><EditSheet key={sheet.id} customer={customer} /></Frame>;
    case 'day': return <Frame><DaySheet customer={customer!} date={sheet.date} /></Frame>;
    case 'stop': return <Frame><StopSheet customer={customer!} /></Frame>;
    case 'restart': return <Frame><RestartSheet customer={customer!} /></Frame>;
    case 'bill': return <Frame><BillSheet customer={customer!} month={sheet.month} /></Frame>;
    case 'backupSent': return <Frame><SentQuestion onAnswer={close} /></Frame>;
    case 'restore': return <Frame><RestoreSheet next={sheet.ledger} createdAt={sheet.createdAt} /></Frame>;
  }
}

function Frame({ children }: { children: ReactNode }) {
  const c = useColors();
  const { t } = useLedger();
  const { close } = useSheets();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; });
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    if (Platform.OS === 'web') window.addEventListener('keydown', key);
    return () => {
      sub.remove();
      if (Platform.OS === 'web') window.removeEventListener('keydown', key);
    };
  }, [close]);
  return (
    <View accessibilityViewIsModal role="dialog" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <Pressable accessible={false} aria-hidden onPress={close} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#040b1cb0' }} />
      <KeyboardAvoidingView behavior="padding" style={[through, { flex: 1, justifyContent: 'flex-end', alignItems: 'center' }]}>
        <View style={{ width: '100%', maxWidth: MAX_WIDTH, maxHeight: (height - insets.top) * 0.92, flexShrink: 1, backgroundColor: c.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingTop: 20, paddingBottom: 12 + insets.bottom, gap: 12 }}>
            {children}
            <Btn label={t.close} tone="plain" onPress={close}><Txt>{t.close}</Txt></Btn>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

function DaySheet({ customer, date }: { customer: Customer; date: DateKey }) {
  const { ledger, today, t, run } = useLedger();
  const { close } = useSheets();
  const { id, name } = customer;
  const say = (l: Ledger) => `${name}, ${dayWord(date, today, t)}: ${qty(mlOn(l, id, date), t)}`;
  const finish = (ml: number | 'usual') => void run(setDay(id, date, ml), say).then((ok) => { if (ok) close(); });
  return (
    <>
      <Txt kind="h2" accessibilityRole="header">{dayWord(date, today, t)}</Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <Txt kind="b" style={{ flexGrow: 1, flexShrink: 1, flexBasis: 130 }}>{name}</Txt>
        <Stepper
          value={qty(mlOn(ledger, id, date), t)} changed={isChanged(ledger, id, date)} lessLabel={t.lessMilk(name)} moreLabel={t.moreMilk(name)}
          onLess={() => void run(stepDay(id, date, -500), say)} onMore={() => void run(stepDay(id, date, 500), say)}
        />
      </View>
      <Pair>
        <Btn label={t.noneD} tone="danger" style={half} onPress={() => finish(0)} />
        <Btn label={t.normal} style={half} onPress={() => finish('usual')} />
      </Pair>
    </>
  );
}

function EditSheet({ customer }: { customer: Customer | null }) {
  const { ledger, today, t, lang, run } = useLedger();
  const { close, open } = useSheets();
  const router = useRouter();
  const c = useColors();
  const plan = customer && currentPlan(ledger, customer, today);
  const lastRate = ledger.plans[ledger.plans.length - 1]?.ratePaisePerLitre;
  const [f, setF] = useState({
    name: customer?.name ?? '', house: customer?.house ?? '', phone: customer?.phone ?? '', alias: customer?.alias ?? '',
    // null = not touched: follows the plan of the chosen day
    qty: plan ? null : '1',
    rate: plan ? null : lastRate ? String(lastRate / 100) : '',
  } as { name: string; house: string; phone: string; alias: string; qty: string | null; rate: string | null });
  // From which day a new quantity or rate counts. Later days only while the start (or restart) is still ahead.
  const earliest = plan && customer ? maxDate(maxDate(today, customer.startDate), plan.from) : today;
  const [from, setFrom] = useState(earliest);
  const [review, setReview] = useState<{ op: Op; after: number } | null>(null);
  const [opening, setOpening] = useState(customer?.openingPaise ? String(Math.abs(customer.openingPaise) / 100) : '');
  const [advance, setAdvance] = useState((customer?.openingPaise ?? 0) < 0);
  const [start, setStart] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const [busy, once] = useBusy();
  const set = (k: keyof typeof f) => (v: string) => { setError(null); setF((x) => ({ ...x, [k]: v })); };

  const changeOpening = (v: string) => { setError(null); setOpening(v); };

  // ---------- speaking into one field; saving always needs the button ----------
  type Problem = SpeechError | 'latin' | 'number' | 'phone';
  const [mic, setMic] = useState<{ field: DictatedField; on: boolean; heard: string; problem: Problem | null } | null>(null);
  const target = useRef<DictatedField | null>(null);
  const speech = useSpeech({
    onPartial: (heard) => setMic((m) => m && { ...m, heard }),
    onResult: (alternatives) => {
      const field = target.current;
      if (!field) return;
      const r = dictate(field, alternatives);
      if (r.ok) (field === 'opening' ? changeOpening : set(field))(r.value);
      setMic({ field, on: false, heard: r.ok ? '' : r.heard, problem: r.ok ? null : r.problem });
    },
    onError: (problem) => setMic((m) => m && { ...m, on: false, heard: '', problem }),
  });
  const micFor = (field: DictatedField, label: string) => {
    const on = mic?.field === field && mic.on;
    return {
      on, label: on ? t.dict.stop : t.dict.speakField(label),
      press: () => {
        if (on) return speech.stop();
        Keyboard.dismiss();
        target.current = field;
        setMic({ field, on: true, heard: '', problem: null });
        speech.start(lang ?? 'mr', []);
      },
    };
  };
  const noteFor = (field: DictatedField) => mic?.field === field && (mic.on || mic.problem) && (
    <View accessibilityLiveRegion="polite" style={{ gap: 6 }}>
      {mic.on ? <Txt style={{ color: c.red }}>{mic.heard || t.listening}</Txt> : (
        <>
          {!!mic.heard && <Txt>{t.heard}: {mic.heard}</Txt>}
          {mic.problem && <Txt role="alert" style={{ color: c.red }}>{t.dict[mic.problem]}</Txt>}
          {mic.problem === 'denied' && <Btn label={t.openSettings} onPress={() => void Linking.openSettings().catch(() => undefined)} />}
          {mic.problem === 'language' && <Btn label={t.getLanguage} onPress={() => void speech.getLanguage(lang ?? 'mr').catch(() => undefined)} />}
        </>
      )}
    </View>
  );
  /** Typing takes over from the microphone. */
  const quiet = () => { if (mic?.on) { speech.cancel(); setMic(null); } };

  const ended = !!customer?.endDate;

  const planThen = customer && !ended ? planOn(ledger, customer.id, from) : null;
  const next = customer && nextChange(ledger, customer.id, from);
  const qtyText = f.qty ?? (planThen ? litres(planThen.usualMl) : '');
  const rateText = f.rate ?? (planThen ? String(planThen.ratePaisePerLitre / 100) : '');
  const usualMl = parseScaled(qtyText, 1000);
  const rate = parseScaled(rateText, 100);
  const badQty = !usualMl || usualMl > MAX_ML;
  const openingSize = opening.trim() ? parseScaled(opening, 100) : 0;
  const badOpening = openingSize === null || openingSize > 1_000_000_000;
  const badRate = !rate || rate > 1_000_000;
  const save = () => {
    quiet();
    const phone = parsePhone(f.phone);
    const details = { name: f.name.trim(), alias: f.alias.trim(), house: f.house.trim(), phone: phone ?? '', openingPaise: advance && openingSize ? -openingSize : openingSize ?? 0 };
    if (!details.name || (!ended && (badQty || badRate))) return setError(t.bad);
    if (phone === null) return setError(t.badPhone);
    if (badOpening) return setError(t.badOpening);
    if (customer && !ended && (!planThen || isBreak(ledger, customer.id, from))) return setError(t.inBreak);
    once(async () => {
      let ok: boolean;
      if (!customer) ok = await run(addCustomer({ id: newId(), ...details, startDate: start, endDate: null }, usualMl!, rate!), `${details.name}: ${t.saved}`);
      else {
        const same = ended || (planThen?.usualMl === usualMl && planThen?.ratePaisePerLitre === rate);
        const op = editCustomer(customer.id, details, same ? null : { from, usualMl: usualMl!, ratePaisePerLitre: rate! });
        if (!same && from < today) {
          const changed = op(ledger)?.apply(ledger);
          if (changed) setReview({ op, after: balancePaise(changed, customer.id, today) });
          return;
        }
        ok = await run(op);
      }
      if (ok) close();
    });
  };
  /** Up to and including which day a change for `from` counts. */
  const planNote = next ? t.fromUntil(dayMonth(from, t), dayMonth(addDays(next, -1), t))
    : from === today ? t.fromNote : from < today ? t.fromPast(dayMonth(from, t)) : t.fromLater(dayMonth(from, t));

  if (review && customer) {
    const line = (label: string, paise: number) => (
      <View style={{ backgroundColor: c.soft, borderRadius: 12, padding: 12 }}>
        <Txt>{label}</Txt>
        <Txt kind="h2">{rupees(paise)} <Txt kind="b">{owes(paise, t)}</Txt></Txt>
      </View>
    );
    return (
      <>
        <Txt kind="h2" accessibilityRole="header">{t.review}</Txt>
        <Txt kind="b">{customer.name}: {qty(usualMl ?? 0, t)} · {rupees(rate ?? 0)}/{t.lit}</Txt>
        <Txt>{planNote}</Txt>
        {line(t.before, balancePaise(ledger, customer.id, today))}
        {line(t.after, review.after)}
        <Pair>
          <Btn label={t.sentNo} tone="danger" disabled={busy} style={half} onPress={() => setReview(null)} />
          <Btn label={t.change} tone="go" disabled={busy} style={half} onPress={() => once(async () => { if (await run(review.op)) close(); })} />
        </Pair>
      </>
    );
  }
  return (
    <>
      <Txt kind="h2" accessibilityRole="header">{customer ? t.edit : t.add}</Txt>
      <Field mic={micFor('name', t.name)} note={noteFor('name')} onFocus={quiet} label={t.name} value={f.name} onChangeText={set('name')} maxLength={80} error={!!error && !f.name.trim()} />
      <Field mic={micFor('house', t.house)} note={noteFor('house')} onFocus={quiet} label={t.house} value={f.house} onChangeText={set('house')} maxLength={20} />
      <Field mic={micFor('phone', t.phone)} note={noteFor('phone')} onFocus={quiet} label={t.phone} value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" maxLength={18} error={!!error && parsePhone(f.phone) === null} />
      {!ended && (
        <>
          <Field mic={micFor('qty', t.qty)} note={noteFor('qty')} onFocus={quiet} label={t.qty} value={qtyText} onChangeText={set('qty')} keyboardType="decimal-pad" maxLength={6} error={!!error && badQty} />
          <Field mic={micFor('rate', t.rate)} note={noteFor('rate')} onFocus={quiet} label={t.rate} value={rateText} onChangeText={set('rate')} keyboardType="decimal-pad" maxLength={7} error={!!error && badRate} />
        </>
      )}
      {customer && !ended && (
        <>
          <DateField
            label={t.planFrom} value={from} onChange={(k) => { setError(null); setFrom(k); }} today={today} min={customer.startDate} max={earliest} t={t}
            blocked={(k) => isBreak(ledger, customer.id, k)}
          />
          <Txt kind="small">{planNote}</Txt>
        </>
      )}
      {!customer && <DateField label={t.startDate} value={start} onChange={setStart} today={today} min={addDays(today, -366)} max={addDays(today, 31)} t={t} />}
      <Field mic={micFor('opening', t.opening)} note={noteFor('opening')} onFocus={quiet} label={t.opening} value={opening} onChangeText={changeOpening} keyboardType="decimal-pad" maxLength={10} placeholder="0" error={!!error && badOpening} />
      <View accessibilityRole="radiogroup"><Pair>
        {[false, true].map((x) => <Btn key={String(x)} radio={advance === x} label={x ? t.adv : t.due} tone={advance === x ? 'go' : 'soft'} style={half} onPress={() => setAdvance(x)} />)}
      </Pair></View>
      <Txt kind="small">{t.openingNote(dayWord(customer?.startDate ?? start, today, t))}</Txt>
      <Field onFocus={quiet} label={t.alias} value={f.alias} onChangeText={set('alias')} maxLength={80} />
      {error && <Txt role="alert" accessibilityLiveRegion="assertive" style={{ color: c.red }}>{error}</Txt>}
      <Btn label={t.save} tone="go" disabled={busy} onPress={save} />
      {customer && !ended && customer.startDate <= today && <Btn label={t.stop} tone="danger" onPress={() => open({ k: 'stop', id: customer.id })} />}
      {customer && !hasHistory(ledger, customer, today) && (
        <Btn
          label={t.del} tone="danger" disabled={busy}
          onPress={() => once(async () => {
            if (await run(removeCustomer(customer.id), `${customer.name}: ${t.removed}`)) {
              close();
              router.navigate('/customers');
            }
          })}
        />
      )}
    </>
  );
}

function StopSheet({ customer }: { customer: Customer }) {
  const { today, t, run } = useLedger();
  const { close } = useSheets();
  const [day, setLast] = useState(maxDate(today, customer.startDate));
  const [busy, once] = useBusy();
  return (
    <>
      <Txt kind="h2" accessibilityRole="header">{t.stop}</Txt>
      <Txt kind="b">{customer.name}</Txt>
      <DateField label={t.lastDay} value={day} onChange={setLast} today={today} min={customer.startDate} max={addDays(today, 31)} t={t} />
      <Txt kind="small">{t.stopNote}</Txt>
      <Btn
        label={t.stop} tone="go" disabled={busy}
        onPress={() => once(async () => { if (await run(endCustomer(customer.id, day), `${customer.name}: ${t.endedOn(dayMonth(day, t))}`)) close(); })}
      />
    </>
  );
}

function RestartSheet({ customer }: { customer: Customer }) {
  const { ledger, today, t, run } = useLedger();
  const { close } = useSheets();
  const first = addDays(customer.endDate ?? today, 1);
  const [day, setFirst] = useState(maxDate(today, first));
  const [busy, once] = useBusy();
  const plan = currentPlan(ledger, customer, today);
  return (
    <>
      <Txt kind="h2" accessibilityRole="header">{t.restart}</Txt>
      <Txt kind="b">{customer.name}{plan ? ` · ${t.usual} ${qty(plan.usualMl, t)} · ${rupees(plan.ratePaisePerLitre)}/${t.lit}` : ''}</Txt>
      <DateField label={t.restartFrom} value={day} onChange={setFirst} today={today} min={first} max={addDays(maxDate(today, first), 31)} t={t} />
      <Txt kind="small">{t.restartNote}</Txt>
      <Btn
        label={t.restart} tone="go" disabled={busy}
        onPress={() => once(async () => { if (await run(restartCustomer(customer.id, day), `${customer.name}: ${t.startsOn(dayMonth(day, t))}`)) close(); })}
      />
    </>
  );
}

function BillSheet({ customer, month }: { customer: Customer; month: MonthKey }) {
  const { ledger, today, t } = useLedger();
  const { show } = useToast();
  const c = useColors();
  const b = monthBill(ledger, customer.id, month, today);
  const status = billStatus(ledger, b, today);
  const text = billText(customer, b, status, t);
  const line = (label: string, value: string, last = false) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12, paddingVertical: 7, borderBottomWidth: last ? 0 : 1, borderColor: c.line }}>
      <Txt kind={last ? 'b' : 'r'} style={last && { fontSize: 21, lineHeight: 30 }}>{label}</Txt>
      <Txt kind={last ? 'b' : 'r'} style={last && { fontSize: 21, lineHeight: 30 }}>{value}</Txt>
    </View>
  );
  const send = () => {
    const to = customer.phone ? `91${customer.phone}` : '';
    Linking.openURL(`https://wa.me/${to}?text=${encodeURIComponent(text)}`).catch(() => show({ text: t.waFail, error: true }));
  };
  const copy = () => void Clipboard.setStringAsync(text).then(
    (ok) => show(ok ? { text: t.copied } : { text: t.copyFail, error: true }),
    () => show({ text: t.copyFail, error: true }),
  );
  return (
    <>
      <View style={{ borderWidth: 2, borderColor: c.dark ? c.link : c.blue, borderRadius: 6, padding: 14 }}>
        <Txt kind="h2" accessibilityRole="header">{t.bill}</Txt>
        <Txt>{monthYear(month, t)}</Txt>
        {line(customer.name, `${t.house} ${customer.house || '–'}`)}
        {billLines(b, status, t).map((x) => <View key={x.label}>{line(x.label, x.value, x.total)}</View>)}
      </View>
      <Btn label={t.wa} tone="go" onPress={send} />
      <Btn label={t.copy} onPress={copy} />
    </>
  );
}

/** The phone never says whether a shared file was really sent, so only the vendor's yes counts as a backup. */
function SentQuestion({ onAnswer }: { onAnswer: (sent: boolean) => void }) {
  const { t, markBackup } = useLedger();
  const [busy, once] = useBusy();
  return (
    <>
      <Txt kind="h2" accessibilityRole="header">{t.sentQ}</Txt>
      <Txt>{t.sentHint}</Txt>
      <Pair>
        <Btn label={t.sentNo} tone="danger" disabled={busy} style={half} onPress={() => onAnswer(false)} />
        <Btn label={t.sentYes} tone="go" disabled={busy} style={half} onPress={() => once(async () => { await markBackup(); onAnswer(true); })} />
      </Pair>
    </>
  );
}

function RestoreSheet({ next, createdAt }: { next: Ledger; createdAt: string | null }) {
  const { ledger, today, t, run } = useLedger();
  const { close } = useSheets();
  const { show } = useToast();
  const c = useColors();
  const [asking, setAsking] = useState(false);
  const [safe, setSafe] = useState(ledger.customers.length === 0);
  const [busy, once] = useBusy();
  const last = [...next.entries, ...next.payments].map((x) => x.date).filter((d) => d <= today).sort().pop();
  const made = createdAt ? new Date(createdAt) : null;
  const names = next.customers.slice(0, 3).map((x) => x.name).join(', ');
  const keepCopy = () => once(async () => {
    try {
      await sendBackup(ledger, today);
    } catch (e) {
      console.error(e);
      return show({ text: t.fileFail, error: true });
    }
    setAsking(true);
  });
  if (asking) return <SentQuestion onAnswer={(sent) => { setAsking(false); if (sent) setSafe(true); }} />;
  return (
    <>
      <Txt kind="h2" accessibilityRole="header">{t.restore}</Txt>
      <View style={{ backgroundColor: c.soft, borderRadius: 12, padding: 12 }}>
        <Txt kind="b">{t.inFile}</Txt>
        {made && <Txt>{t.madeOn}: {dayMonth(toKey(made), t)} {made.getFullYear()}, {made.getHours()}:{String(made.getMinutes()).padStart(2, '0')}</Txt>}
        <Txt>{t.cust}: {next.customers.length}{names ? ` (${names}${next.customers.length > 3 ? '…' : ''})` : ''}</Txt>
        <Txt>{t.payments}: {next.payments.length}</Txt>
        {last && <Txt>{t.lastRecord}: {dayMonth(last, t)} {last.slice(0, 4)}</Txt>}
      </View>
      <Txt style={{ color: c.red }}>{t.restoreWarn}</Txt>
      {ledger.customers.length > 0 && <Btn label={safe ? `✓ ${t.backup}` : t.safetyFirst} disabled={busy || safe} onPress={keepCopy} />}
      <Btn label={t.replaceAll} tone="go" disabled={busy || !safe} onPress={() => once(async () => { if (await run(replaceAll(next), t.restored)) close(); })} />
    </>
  );
}
