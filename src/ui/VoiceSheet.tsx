import * as Linking from 'expo-linking';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { addDays, planOn, resolveQuantity, type Customer, type DateKey, type Id, type ParsedAction, type ParsedDay } from '@/domain';
import type { Strings } from '@/i18n';
import { parseCommand } from '@/voice/parser';
import { speak, stopSpeaking } from '@/voice/speak';
import { useSpeech } from '@/voice/useSpeech';
import { addPayment, newId, setDay, type Op } from './changes';
import { dayMonth, litres, qty, rupees, spokenLitres } from './format';
import { Btn, dayWord, half, Icon, Input, Pair, Txt, useBusy } from './kit';
import { useLedger } from './ledger';
import { useSheets } from './sheetState';
import type { SpeechError } from './speechTypes';
import { useColors } from './theme';

type VoiceError = keyof Strings['err'];
interface Command { action: ParsedAction; day: ParsedDay; ids: Id[] }
type Act = { id: Id; date: DateKey } & ({ type: 'quantity'; ml: number } | { type: 'payment'; amountPaise: number });
type State =
  | { k: 'listening'; heard: string }
  | { k: 'idle'; heard: string; err: VoiceError | null }
  | { k: 'pick'; heard: string; cmd: Command; none: boolean }
  | { k: 'when'; heard: string; cmd: Command }
  | { k: 'confirm'; heard: string; act: Act };

export function VoiceSheet() {
  const { ledger, today, lang: chosen, t, run, logVoice } = useLedger();
  const { close, open, viewDate, setViewDate } = useSheets();
  const lang = chosen ?? 'mr';
  const c = useColors();
  const [state, setState] = useState<State>({ k: 'listening', heard: '' });
  const [text, setText] = useState('');
  const [find, setFind] = useState('');
  const [busy, once] = useBusy();
  const customers = ledger.customers;

  // ---------- words for the screen, the log and the voice ----------
  const nameOf = (id: Id) => customers.find((x) => x.id === id)?.name ?? '';
  const describe = (act: Act) =>
    `${dayWord(act.date, today, t)}: ${act.type === 'payment' ? `${rupees(act.amountPaise)} ${t.paid}` : act.ml === 0 ? t.noneD : qty(act.ml, t)}`;
  /** The understood action before customer and day are known. */
  const describeCommand = ({ action }: Command) => {
    if (action.type === 'payment') return `${rupees(action.amountPaise)} ${t.paid}`;
    if (!('ml' in action)) return action.mode === 'none' ? t.noneD : t.normal;
    return `${action.mode === 'more' ? '+' : action.mode === 'less' ? '−' : ''}${qty(action.ml, t)}`;
  };

  // ---------- what was said -> what to do ----------
  /** Days the command can mean. 'कल' can be either side of today. */
  const datesFor = (cmd: Pick<Command, 'action' | 'day'>): DateKey[] => {
    const day = { today, tomorrow: addDays(today, 1), yesterday: addDays(today, -1) };
    if (cmd.action.type === 'payment') {
      // Money can only have arrived already, so 'कल' is yesterday here and needs no question.
      return [cmd.day === 'yesterday' || cmd.day === 'kal' ? day.yesterday : day.today];
    }
    if (cmd.day === 'kal') return [day.yesterday, day.tomorrow];
    return [cmd.day === 'unspecified' ? viewDate : day[cmd.day]];
  };
  /** Ended customers can still pay, but not get milk. */
  const possible = (cmd: Pick<Command, 'action' | 'day'>, id: Id) =>
    cmd.action.type === 'payment' || datesFor(cmd).some((d) => planOn(ledger, id, d) !== null);

  const fail = (heard: string, err: VoiceError) => {
    logVoice({ heard, understood: err, outcome: 'not_understood' });
    setState({ k: 'idle', heard, err });
  };

  const proceed = (cmd: Command, heard: string, chosenDate?: DateKey) => {
    const id = cmd.ids[0];
    if (cmd.ids.length !== 1 || !id) {
      setFind('');
      return setState({ k: 'pick', heard, cmd, none: cmd.ids.length === 0 });
    }
    const dates = datesFor(cmd);
    if (!chosenDate && dates.length > 1) return setState({ k: 'when', heard, cmd });
    const date = chosenDate ?? dates[0]!;
    let act: Act;
    if (cmd.action.type === 'payment') act = { id, date, type: 'payment', amountPaise: cmd.action.amountPaise };
    else {
      if (!planOn(ledger, id, date)) return fail(heard, 'no_plan');
      const ml = resolveQuantity(ledger, id, date, cmd.action);
      if (ml === null) return fail(heard, 'too_much');
      act = { id, date, type: 'quantity', ml };
    }
    setState({ k: 'confirm', heard, act });
    const day = dayWord(date, today, t);
    void speak(
      act.type === 'payment' ? t.sayPay(nameOf(id), day, litres(act.amountPaise * 10))
        : act.ml === 0 ? t.sayNone(nameOf(id), day) : t.sayQty(nameOf(id), day, spokenLitres(act.ml, t)),
      lang,
    );
  };

  const understand = (alternatives: string[]) => {
    const read = alternatives.map((heard): { heard: string; rank: number; cmd?: Command; err?: VoiceError } => {
      const r = parseCommand(heard, customers);
      if (!r.ok) return { heard, rank: 5, err: r.error };
      if (r.action.type === 'payment' && r.day === 'tomorrow') return { heard, rank: 4, err: 'pay_later' };
      const cmd = { action: r.action, day: r.day, ids: r.customerIds.filter((id) => possible(r, id)) };
      if (r.customerIds.length && !cmd.ids.length) return { heard, rank: 2, err: 'no_plan' };
      return { heard, rank: cmd.ids.length === 1 ? 0 : cmd.ids.length ? 1 : 3, cmd };
    });
    const best = read.reduce((a, b) => (b.rank < a.rank ? b : a));
    if (best.cmd) proceed(best.cmd, best.heard);
    else fail(best.heard, best.err ?? 'not_understood');
  };

  // ---------- microphone ----------
  const speech = useSpeech({
    onPartial: (heard) => setState((s) => (s.k === 'listening' ? { k: 'listening', heard } : s)),
    onResult: understand,
    onError: (e: SpeechError) => fail('', e),
  });
  const names = useMemo(() => {
    const active = customers.filter((x) => !x.endDate);
    return [...new Set(active.flatMap((x) => [x.name, ...x.name.split(/\s+/)]))].filter(Boolean).slice(0, 200);
  }, [customers]);
  const listen = useCallback(() => {
    stopSpeaking();
    setState({ k: 'listening', heard: '' });
    speech.start(lang, names);
  }, [speech, lang, names]);
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !customers.length) return;
    started.current = true;
    listen();
  }, [listen, customers.length]);

  // Leaving with a question still open counts as "not right" in the voice log.
  const pending = useRef<{ heard: string; understood: string } | null>(null);
  const log = useRef(logVoice);
  useEffect(() => {
    log.current = logVoice;
    pending.current = state.k === 'idle' || !state.heard ? null : {
      heard: state.heard,
      understood: state.k === 'confirm' ? `${nameOf(state.act.id)} | ${describe(state.act)}` : state.k === 'listening' ? '' : describeCommand(state.cmd),
    };
  });
  useEffect(() => () => {
    stopSpeaking();
    if (pending.current) log.current({ ...pending.current, outcome: 'rejected' });
  }, []);

  const submit = (typed: string) => {
    const value = typed.trim();
    if (!value) return;
    speech.cancel();
    stopSpeaking();
    setText('');
    understand([value]);
  };
  const reject = () => {
    if (pending.current) logVoice({ ...pending.current, outcome: 'rejected' });
    listen();
  };
  const confirm = (act: Act) => once(async () => {
    stopSpeaking();
    const op: Op = act.type === 'payment'
      ? addPayment({ id: newId(), customerId: act.id, date: act.date, amountPaise: act.amountPaise })
      : setDay(act.id, act.date, act.ml);
    if (!(await run(op, `${nameOf(act.id)}: ${describe(act)}`))) return; // the card stays, so nothing has to be said again
    if (pending.current) logVoice({ ...pending.current, outcome: 'confirmed' });
    pending.current = null;
    if (act.type === 'quantity') setViewDate(act.date);
    close();
  });

  const examples = useMemo(() => {
    const active = customers.filter((x) => planOn(ledger, x.id, today));
    if (!active.length) return [];
    const n = (i: number) => active[i % active.length]!.name;
    const house = active.find((x) => x.house)?.house;
    return [t.ex.none(n(0)), t.ex.more(n(1)), ...(house ? [t.ex.house(house)] : []), t.ex.pay(n(2)), t.ex.tomorrow(n(3))];
  }, [customers, ledger, today, t]);

  // ---------- screens ----------
  const said = (label = '') => state.heard ? (
    <View style={{ backgroundColor: c.soft, borderRadius: 12, padding: 12 }}>
      <Txt accessibilityLiveRegion="polite" style={{ fontSize: 19, lineHeight: 28 }}>{label}{state.heard}</Txt>
    </View>
  ) : null;

  if (!customers.length) {
    return (
      <>
        <Txt kind="h2" accessibilityRole="header">{t.say}</Txt>
        <Txt>{t.needCustomer}</Txt>
        <Btn label={t.addFirst} tone="go" onPress={() => open({ k: 'edit', id: null })} />
      </>
    );
  }

  if (state.k === 'pick') {
    const q = find.trim().toLowerCase();
    const list: Customer[] = customers
      .filter((x) => (state.none ? possible(state.cmd, x.id) : state.cmd.ids.includes(x.id)))
      .filter((x) => !q || `${x.name} ${x.alias} ${x.house}`.toLowerCase().includes(q));
    return (
      <>
        <Txt kind="h2" accessibilityRole="header">{state.none ? t.notFound : t.who}</Txt>
        {said(`${t.heard}: `)}
        <Txt kind="h2">{describeCommand(state.cmd)}</Txt>
        {state.none && customers.length > 8 && <Input value={find} onChangeText={setFind} placeholder={t.find} accessibilityLabel={t.find} />}
        {!list.length && <Txt>{t.noMatch}</Txt>}
        {/* The search box narrows a long list; drawing hundreds of buttons is slow on a cheap phone. */}
        {list.slice(0, 60).map((x) => {
          const side = x.endDate && x.endDate < today ? t.endedOn(dayMonth(x.endDate, t)) : `${t.house} ${x.house || '–'}`;
          return (
            <Btn key={x.id} label={`${x.name}, ${side}`} onPress={() => proceed({ ...state.cmd, ids: [x.id] }, state.heard)}>
              <View style={{ flexDirection: 'row', width: '100%', gap: 10, alignItems: 'center' }}>
                <Txt kind="b" style={{ flex: 1, color: c.link }}>{x.name}</Txt>
                <Txt style={{ flexShrink: 1, color: c.link }}>{side}</Txt>
              </View>
            </Btn>
          );
        })}
        <Btn label={t.nope} tone="danger" onPress={reject} />
      </>
    );
  }
  if (state.k === 'when') {
    const choice = (label: string, date: DateKey) => (
      <Btn label={`${label}, ${dayMonth(date, t)}`} style={half} onPress={() => proceed(state.cmd, state.heard, date)}>
        <Txt kind="b" style={{ color: c.link, textAlign: 'center' }}>{label}{'\n'}{dayMonth(date, t)}</Txt>
      </Btn>
    );
    return (
      <>
        <Txt kind="h2" accessibilityRole="header">{t.when}</Txt>
        {said(`${t.heard}: `)}
        <Txt kind="b">{nameOf(state.cmd.ids[0]!)}: {describeCommand(state.cmd)}</Txt>
        <Pair>{choice(t.yest, addDays(today, -1))}{choice(t.tom, addDays(today, 1))}</Pair>
      </>
    );
  }
  if (state.k === 'confirm') {
    const { act } = state;
    const plan = planOn(ledger, act.id, act.date);
    return (
      <>
        {said(`${t.heard}: `)}
        <View>
          <Txt kind="h2" accessibilityRole="header">{nameOf(act.id)}</Txt>
          <Txt>{t.house} {customers.find((x) => x.id === act.id)?.house || '–'}{act.type === 'quantity' && plan ? ` · ${t.usual} ${qty(plan.usualMl, t)}` : ''}</Txt>
        </View>
        <Txt kind="h1">{describe(act)}</Txt>
        <Pair>
          <Btn label={t.nope} tone="danger" disabled={busy} style={half} onPress={reject} />
          <Btn label={t.yes} tone="go" disabled={busy} style={half} onPress={() => confirm(act)} />
        </Pair>
      </>
    );
  }

  const err = state.k === 'idle' ? state.err : null;
  return (
    <>
      <Txt kind="h2" accessibilityRole="header">{state.k === 'listening' ? t.listening : t.say}</Txt>
      {state.k === 'listening' && <LiveMic label={t.ok} onPress={speech.stop} />}
      {said()}
      {err && <Txt role="alert" accessibilityLiveRegion="assertive" style={{ color: c.red }}>{t.err[err]}</Txt>}
      {err === 'denied' && <Btn label={t.openSettings} onPress={() => void Linking.openSettings().catch(() => undefined)} />}
      {err === 'language' && <Btn label={t.getLanguage} onPress={() => void speech.getLanguage(lang).catch(() => undefined)} />}
      {state.k === 'idle' && err !== 'no_recogniser' && <Btn label={t.speak} tone="go" onPress={listen} />}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Input
          value={text} onChangeText={setText} placeholder={t.type} accessibilityLabel={t.type} style={{ flex: 1 }} returnKeyType="go"
          onSubmitEditing={() => submit(text)}
          onFocus={() => { if (state.k === 'listening') { speech.cancel(); setState({ k: 'idle', heard: '', err: null }); } }}
        />
        <Btn label={t.ok} onPress={() => submit(text)} />
      </View>
      {examples.length > 0 && <Txt kind="b">{t.tryThis}</Txt>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {examples.map((e) => (
          <Btn key={e} label={e} onPress={() => submit(e)} style={{ minHeight: 48, paddingHorizontal: 12 }}><Txt style={{ fontSize: 15, lineHeight: 23 }}>{e}</Txt></Btn>
        ))}
      </View>
    </>
  );
}

function LiveMic({ onPress, label }: { onPress: () => void; label: string }) {
  const c = useColors();
  const [scale] = useState(() => new Animated.Value(1));
  useEffect(() => {
    const step = (toValue: number) => Animated.timing(scale, { toValue, duration: 600, useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([step(1.1), step(1)]));
    loop.start();
    return () => loop.stop();
  }, [scale]);
  return (
    <Animated.View style={{ alignSelf: 'center', marginVertical: 6, transform: [{ scale }] }}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ width: 104, height: 104, borderRadius: 52, backgroundColor: c.mic, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="mic" size={54} />
      </Pressable>
    </Animated.View>
  );
}
