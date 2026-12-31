import type { Customer, Id, ParsedAction, ParsedDay, ParseError } from '@/domain/types';
import { parseCommand } from './parser';

export interface Command { action: ParsedAction; day: ParsedDay; ids: Id[] }
export type Understood =
  | { ok: false; error: ParseError | 'no_plan' }
  /** ids: 1 = known, 2+ = ask which one, 0 = nobody found, choose from everyone. */
  | { ok: true; command: Command };

const sameAction = (a: ParsedAction, b: ParsedAction): boolean =>
  a.type === 'payment'
    ? b.type === 'payment' && a.amountPaise === b.amountPaise
    : b.type === 'quantity' && a.mode === b.mode && ('ml' in a ? a.ml : null) === ('ml' in b ? b.ml : null);

/**
 * Decides what the recogniser's alternatives (most likely first) mean. The first one alone decides
 * action, amount and day. The others may only supply a customer the first one did not contain, and only
 * if they agree on everything else: "...यांना पाचशे रुपये दिले" (paid out) must not become a payment
 * because a less likely reading says "...यांनी".
 * `possible`: can this customer have this command at all, e.g. was milk being delivered on that day?
 */
export function understand(
  alternatives: readonly string[],
  customers: Customer[],
  possible: (c: Pick<Command, 'action' | 'day'>, id: Id) => boolean,
): Understood {
  const top = parseCommand(alternatives[0] ?? '', customers);
  if (!top.ok) return top;
  const command = (ids: Id[]): Understood => ({ ok: true, command: { action: top.action, day: top.day, ids } });
  if (top.customerIds.length > 0) {
    const ids = top.customerIds.filter((id) => possible(top, id));
    return ids.length ? command(ids) : { ok: false, error: 'no_plan' };
  }
  const supplied = new Set<Id>();
  for (const text of alternatives.slice(1)) {
    const r = parseCommand(text, customers);
    if (r.ok && r.day === top.day && sameAction(top.action, r.action)) r.customerIds.filter((id) => possible(top, id)).forEach((id) => supplied.add(id));
  }
  return command(customers.map((c) => c.id).filter((id) => supplied.has(id)));
}
