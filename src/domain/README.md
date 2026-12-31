# Module contracts (owned by the lead)

`src/domain/index.ts` (agent A). Pure functions, no React Native imports:
- dates.ts: `toKey(d: Date): DateKey`, `addDays(k, n)`, `monthOf(k): MonthKey`, `addMonths(m, n)`, `firstDay(m)`, `lastDay(m)`, `daysInMonth(m)`, `weekday(k)` (0 = Sunday). Never use toISOString for dates.
- ledger.ts:
  - `planOn(l, customerId, date): Plan | null` (null before startDate or after endDate)
  - `mlOn(l, customerId, date): number`; `isChanged(l, customerId, date): boolean` (entry differs from the usual)
  - `dayAmountPaise(ml, ratePaisePerLitre)` = Math.round(ml * rate / 1000). Rounding happens PER DAY so that months always add up.
  - `monthBill(l, customerId, month, today): MonthBill`, `balancePaise(l, customerId, today)`. Milk counts only for days <= today; payments dated after today are ignored. `monthBill(...current month).duePaise === balancePaise(...)`.
  - `activeOn(l, date): Customer[]`, `totalMlOn(l, date)`
  - `resolveQuantity(l, customerId, date, action): number | null` for a ParsedAction of type quantity: more/less are relative to the USUAL quantity, less never goes below 0, null if no plan that day or result > 50000 ml.
- `src/voice/parser.ts` (agent A): `parseCommand(text: string, customers: Customer[]): ParseResult`

`src/data/index.ts` (agent B):
- `interface Repo` with async methods: `init()`, `load(): Promise<Ledger>`, `saveCustomer(c: Customer, plan: Plan | null)` (one transaction; a plan with the same customer+from replaces the old), `endCustomer(id, endDate)`, `reactivateCustomer(id)`, `deleteCustomer(id)` (hard delete with all rows, used only to undo or for customers with no history), `setEntry(e: DayEntry)`, `clearEntry(customerId, date)`, `addPayment(p)`, `deletePayment(id)`, `addVoiceLog(r)`, `listVoiceLog()`, `clearVoiceLog()`, `getSetting(key): Promise<string | null>`, `setSetting(key, value)`, `replaceAll(l: Ledger)` (one transaction, for restore), 
- `openRepo(): Promise<Repo>`: expo-sqlite in `openRepo.native.ts`; in `openRepo.ts` (web, for development only) an in-memory repo persisted to localStorage.
- `backup.ts`: `makeBackup(l: Ledger, now: Date): string` (versioned JSON), `readBackup(text): { ok: true; ledger: Ledger } | { ok: false; error: 'not_json' | 'wrong_format' | 'newer_version' | 'bad_data' }` with full validation, including references.
- `backupFile.native.ts` / `backupFile.ts`: `shareBackup(text, fileName)`, `pickBackup(): Promise<string | null>`.

`src/app`, `src/ui`, `src/i18n`, `src/voice/useSpeech*.ts`, `src/voice/speak.ts` (agent C). Reads through the domain functions, writes through the Repo.
