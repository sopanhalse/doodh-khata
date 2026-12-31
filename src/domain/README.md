# Module contracts (owned by the lead)

`src/domain/index.ts` (agent A). Pure functions, no React Native imports:
- dates.ts: `toKey(d: Date): DateKey`, `addDays(k, n)`, `monthOf(k): MonthKey`, `addMonths(m, n)`, `firstDay(m)`, `lastDay(m)`, `daysInMonth(m)`, `weekday(k)` (0 = Sunday). Never use toISOString for dates.
- ledger.ts:
  - `planOn(l, customerId, date): Plan | null` (null before startDate or after endDate)
  - `mlOn(l, customerId, date): number`; `isChanged(l, customerId, date): boolean` (entry differs from the usual)
  - `dayAmountPaise(ml, ratePaisePerLitre)` = Math.round(ml * rate / 1000). Rounding happens PER DAY so that months always add up.
  - `monthBill(l, customerId, month, today): MonthBill`, `balancePaise(l, customerId, today)`. Milk counts only for days <= today; payments dated after today are ignored. `monthBill(...current month).duePaise === balancePaise(...)`.
  - `billStatus(l, bill, today): BillStatus`: payments received after that month up to today, and what remains of that bill (never negative). Lists, totals and messages ask only for what remains.
  - `Customer.openingPaise` (what was owed before startDate, negative = advance) is part of `balancePaise` and of `previousPaise`, never of milk. `openingMonth(c, today)` is the first month whose bill shows it: the start month, or the current month while the start is still ahead, so that known dues never disappear from the balance.
  - `activeOn(l, date): Customer[]`, `totalMlOn(l, date)`
  - `resolveQuantity(l, customerId, date, action): number | null` for a ParsedAction of type quantity: more/less are relative to the USUAL quantity, less never goes below 0, null if no plan that day or result > 50000 ml.
- `src/voice/parser.ts` (agent A): `parseCommand(text: string, customers: Customer[]): ParseResult`
- `src/voice/understand.ts`: `understand(alternatives, customers, possible)`. The first alternative decides; the others may only supply a missing customer.

`src/data/index.ts` (agent B):
- `interface Repo` with async methods: `init()`, `load(): Promise<Ledger>`, `saveCustomer(c: Customer, plan: Plan | null)` (one transaction; a plan with the same customer+from replaces the old), `undoPlan(c, from)` (saves the customer and deletes its plan from that day, one transaction), `endCustomer(id, endDate)`, `reactivateCustomer(id)` (undo of ending), `restartCustomer(id, plans, clearDates)` (saves the plans, clears those days and clears endDate in one transaction), `deleteCustomer(id)` (hard delete with all rows, used only to undo or for customers with no history), `setEntry(e: DayEntry)`, `clearEntry(customerId, date)`, `addPayment(p)`, `deletePayment(id)`, `addVoiceLog(r)`, `listVoiceLog()`, `clearVoiceLog()`, `getSetting(key): Promise<string | null>`, `setSetting(key, value)`, `replaceAll(l: Ledger)` (one transaction, for restore), 
- `openRepo(): Promise<Repo>`: expo-sqlite in `openRepo.native.ts`; in `openRepo.ts` (web, for development only) an in-memory repo persisted to localStorage.
- `backup.ts`: `makeBackup(l: Ledger, now: Date): string` (versioned JSON), `readBackup(text): { ok: true; ledger: Ledger; createdAt: string | null } | { ok: false; error: 'not_json' | 'wrong_format' | 'newer_version' | 'bad_data' }` with full validation, including references.
- `backupFile.native.ts` / `backupFile.ts`: `shareBackup(text, fileName)`, `pickBackup(): Promise<string | null>`.

`src/app`, `src/ui`, `src/i18n`, `src/voice/useSpeech*.ts`, `src/voice/speak.ts` (agent C). Reads through the domain functions, writes through the Repo.
