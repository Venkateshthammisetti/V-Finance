/**
 * Credit-card bill status. A bill is only "paid" when the user has recorded payments
 * covering it — nothing here ever assumes a payment happened.
 */
import { type BasisPoints, type Paise, ratioBp } from './money.js';
import { type DateKey } from './time.js';

export type CardBillStatus =
  /** No statement entered yet: the whole outstanding is what is owed. */
  | 'no_statement'
  | 'unpaid'
  | 'minimum_paid'
  | 'paid'
  /** Past the due date and not even the minimum recorded as paid. */
  | 'overdue';

export interface CardBillInput {
  outstandingPaise: Paise;
  creditLimitPaise: Paise | null;
  statementDate: DateKey | null;
  statementBalancePaise: Paise | null;
  minimumDuePaise: Paise | null;
  dueDate: DateKey | null;
  /** Card payments recorded on or after the statement date. */
  paidSinceStatementPaise: Paise;
}

export interface CardBill {
  status: CardBillStatus;
  /** What is still owed on the current statement (or the whole outstanding without one). */
  amountDuePaise: Paise;
  minimumRemainingPaise: Paise;
  utilisationBp: BasisPoints | null;
}

export function computeCardBill(input: CardBillInput, today: DateKey): CardBill {
  const utilisationBp = input.creditLimitPaise ? ratioBp(Math.max(input.outstandingPaise, 0), input.creditLimitPaise) : null;

  if (input.statementBalancePaise === null) {
    const amountDuePaise = Math.max(input.outstandingPaise, 0);
    return {
      status: amountDuePaise === 0 ? 'paid' : 'no_statement',
      amountDuePaise,
      minimumRemainingPaise: 0,
      utilisationBp,
    };
  }

  const amountDuePaise = Math.max(input.statementBalancePaise - input.paidSinceStatementPaise, 0);
  const minimumRemainingPaise = Math.max((input.minimumDuePaise ?? 0) - input.paidSinceStatementPaise, 0);
  let status: CardBillStatus;
  if (amountDuePaise === 0) status = 'paid';
  else if (input.minimumDuePaise !== null && minimumRemainingPaise === 0) status = 'minimum_paid';
  else if (input.dueDate !== null && today > input.dueDate) status = 'overdue';
  else status = 'unpaid';

  return { status, amountDuePaise, minimumRemainingPaise, utilisationBp };
}
