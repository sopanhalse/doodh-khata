import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, Share, View } from 'react-native';
import { pickBackup, readBackup } from '@/data';
import { toKey, type VoiceLogRow } from '@/domain';
import { LANGS } from '@/i18n';
import { sendBackup } from '@/ui/backup';
import { dayMonth } from '@/ui/format';
import { Head } from '@/ui/Head';
import { Btn, half, Page, Pair, Txt, useBusy } from '@/ui/kit';
import { useLedger } from '@/ui/ledger';
import { useSheets } from '@/ui/sheetState';
import { MIC_RISE, TAB_BAR, useColors } from '@/ui/theme';
import { useToast } from '@/ui/toast';

export default function Settings() {
  const { ledger, today, lang, t, setLang, lastBackup, backupDue, listVoiceLog } = useLedger();
  const { sheet, open } = useSheets();
  const { show } = useToast();
  const router = useRouter();
  const c = useColors();
  const [busy, once] = useBusy();
  const [log, setLog] = useState<VoiceLogRow[]>([]);
  useFocusEffect(useCallback(() => {
    if (!sheet) listVoiceLog().then(setLog, (e) => console.error(e)); // again after the voice sheet closes
  }, [listVoiceLog, sheet]));

  const backup = () => once(async () => {
    try {
      await sendBackup(ledger, today);
    } catch (e) {
      console.error(e);
      return show({ text: t.fileFail, error: true });
    }
    open({ k: 'backupSent' }); // the share sheet does not tell whether anything was sent
  });
  const restore = () => once(async () => {
    try {
      const text = await pickBackup();
      if (text === null) return;
      const r = readBackup(text);
      if (r.ok) open({ k: 'restore', ledger: r.ledger, createdAt: r.createdAt });
      else show({ text: t.restoreErr[r.error], error: true });
    } catch (e) {
      console.error(e);
      show({ text: t.fileFail, error: true });
    }
  });
  const logText = () => ['time\tlang\theard\toutcome\tunderstood', ...log.map((r) => [r.at, r.lang, r.heard, r.outcome, r.understood].join('\t'))].join('\n');
  const shareLog = () => void Share.share({ message: logText() }).catch(() => show({ text: t.fileFail, error: true }));
  const copyLog = () => void Clipboard.setStringAsync(logText()).then(
    (ok) => show(ok ? { text: t.copied } : { text: t.copyFail, error: true }),
    () => show({ text: t.copyFail, error: true }),
  );
  const title = (text: string) => <Txt kind="h2" accessibilityRole="header" style={{ fontSize: 22, marginTop: 14 }}>{text}</Txt>;
  return (
    <Page>
      <ScrollView contentContainerStyle={{ paddingBottom: TAB_BAR + MIC_RISE + 90 }}>
        <Head back={{ label: t.today, go: () => router.navigate('/') }}><Txt kind="h1" accessibilityRole="header" style={{ color: '#fff' }}>{t.settings}</Txt></Head>
        <View style={{ paddingHorizontal: 16, gap: 10 }}>
          {title(t.language)}
          <Pair>
            {LANGS.map((l) => <Btn key={l.lang} label={l.label} tone={l.lang === lang ? 'go' : 'soft'} style={half} onPress={() => void setLang(l.lang)} />)}
          </Pair>

          {title(t.backup)}
          <Txt>{t.backupNote}</Txt>
          <Txt kind="b" style={backupDue && { color: c.red }}>
            {backupDue ? `${t.backupOld} ` : ''}{lastBackup ? t.lastBackup(dayMonth(toKey(new Date(lastBackup)), t)) : t.noBackup}
          </Txt>
          <Btn label={t.backupDo} tone="go" disabled={busy || !ledger.customers.length} onPress={backup} />
          <Btn label={t.restore} disabled={busy} onPress={restore} />

          {title(t.log)}
          <Txt>{log.length ? t.logCount(log.filter((r) => r.outcome === 'confirmed').length, log.length) : t.logEmpty}</Txt>
          {log.length > 0 && (
            <>
              <Txt kind="small">{t.logNote}</Txt>
              <Pair>
                <Btn label={t.logShare} style={half} onPress={shareLog} />
                <Btn label={t.copy} style={half} onPress={copyLog} />
              </Pair>
              {log.slice(0, 30).map((r) => (
                <View key={r.id} style={{ borderBottomWidth: 1, borderColor: c.line, paddingVertical: 6 }}>
                  <Txt><Txt kind="b" style={{ color: r.outcome === 'confirmed' ? c.link : c.red }}>{r.outcome === 'confirmed' ? '✓' : '×'}</Txt> {r.heard || '–'}</Txt>
                  <Txt kind="small">{r.outcome === 'not_understood' && r.understood in t.err ? t.err[r.understood as keyof typeof t.err] : r.understood}</Txt>
                </View>
              ))}
            </>
          )}
        </View>
      </ScrollView>
    </Page>
  );
}
