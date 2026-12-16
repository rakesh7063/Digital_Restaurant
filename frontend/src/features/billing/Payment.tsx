import { useState } from 'react';
import { Banknote, Smartphone } from 'lucide-react';
import { Button, Input } from '@/components/ui';
import { inr } from '@/lib/money';
import type { Bill, Action } from './api';

export function Payment({
  bill,
  act,
  blocked,
  allowReference = false,
}: {
  bill: Bill;
  act: Action;
  blocked: boolean;
  allowReference?: boolean;
}) {
  const [method, setMethod] = useState<'CASH' | 'UPI'>('CASH');
  const [reference, setReference] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  if (bill.status !== 'OPEN') return null;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!blocked && confirmed)
          void act('payments', {
            billId: bill.id,
            amount: bill.total,
            method,
            ...(allowReference && reference.trim()
              ? { reference: reference.trim() }
              : {}),
          });
      }}
    >
      <fieldset disabled={blocked} className="space-y-5">
        <legend className="mb-2 text-lg font-bold">Record payment</legend>
        <p className="text-3xl font-bold text-primary">{inr(bill.total)}</p>
        <p className="text-sm text-muted">
          Collect payment separately. This records money already received.
        </p>
        <div className="grid grid-cols-2 gap-2">
          {(['CASH', 'UPI'] as const).map((m) => (
            <Button
              type="button"
              className="flex-col px-1 py-3"
              variant={method === m ? 'default' : 'outline'}
              aria-pressed={method === m}
              key={m}
              onClick={() => {
                setMethod(m);
                setConfirmed(false);
                setReference('');
              }}
            >
              {m === 'CASH' ? (
                <>
                  <Banknote />
                  Cash
                </>
              ) : (
                <>
                  <Smartphone />
                  External UPI
                </>
              )}
            </Button>
          ))}
        </div>
        {allowReference && (
          <label className="block">
            Reference (optional)
            <Input
              className="mt-2"
              pattern="[A-Za-z0-9][A-Za-z0-9 ._\/\-]{0,63}"
              maxLength={64}
              value={reference}
              onChange={(e) => {
                setReference(e.target.value);
                setConfirmed(false);
              }}
            />
          </label>
        )}
        <label className="flex gap-3 items-center min-h-12">
          <input
            className="size-5 shrink-0 accent-teal-700"
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          I received {inr(bill.total)} by {method === 'CASH' ? 'cash' : 'UPI'}
        </label>
        <Button
          type="submit"
          className="w-full"
          disabled={!confirmed || blocked}
        >
          Confirm payment
        </Button>
      </fieldset>
    </form>
  );
}
