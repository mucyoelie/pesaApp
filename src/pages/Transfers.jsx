import { useState } from 'react';
import { ArrowRightLeft } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import { Card, CardBody, CardHeader } from '../components/ui/Card.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import { Field, Select, TextInput } from '../components/ui/Field.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useWallet } from '../context/WalletContext.jsx';
import useApiQuery from '../hooks/useApiQuery.js';
import { api } from '../lib/api.js';
import { formatMoney, toCents } from '../lib/format.js';

const emptyForm = { fromAccountId: '', toAccountId: '', amount: '', note: '' };

export default function Transfers() {
  const { accounts, refresh } = useWallet();
  const { push } = useToast();
  const active = accounts.filter((account) => !account.is_archived);

  const [form, setForm] = useState(emptyForm);
  const [reference, setReference] = useState(() => crypto.randomUUID());
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [busy, setBusy] = useState(false);
  const historyQuery = useApiQuery('/transfers');
  const history = historyQuery.payload?.data ?? [];

  const update = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
  };

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    const nextErrors = {};
    if (!form.fromAccountId) nextErrors.fromAccountId = 'Pick the account to take money from';
    if (!form.toAccountId) nextErrors.toAccountId = 'Pick the account to send money to';
    if (form.fromAccountId && form.fromAccountId === form.toAccountId) {
      nextErrors.toAccountId = 'Choose two different accounts';
    }
    const amountCents = toCents(form.amount);
    if (!Number.isInteger(amountCents) || amountCents <= 0) {
      nextErrors.amount = 'Enter an amount greater than zero';
    }

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setBusy(true);
    try {
      // The same reference is sent again if this request is retried.
      const result = await api.transfers.create({
        from_account_id: Number(form.fromAccountId),
        to_account_id: Number(form.toAccountId),
        amount_cents: amountCents,
        reference,
        note: form.note.trim(),
      });

      const message = result.meta?.duplicate
        ? 'This transfer was already saved. The money was not moved again.'
        : `Moved ${formatMoney(amountCents)}.`;

      setSuccess(message);
      push({ title: result.meta?.duplicate ? 'Already transferred' : 'Transfer complete', description: message });
      setForm((current) => ({ ...current, amount: '', note: '' }));
      setReference(crypto.randomUUID());
      await refresh();
      historyQuery.reload();
    } catch (requestError) {
      setError(requestError.message);
      setFieldErrors({
        fromAccountId: requestError.fieldError?.('from_account_id') ?? undefined,
        toAccountId: requestError.fieldError?.('to_account_id') ?? undefined,
        amount: requestError.fieldError?.('amount_cents') ?? undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Transfer"
        description="Move money between your own accounts. A repeated request will not move the money twice."
      />

      {active.length < 2 ? (
        <EmptyState
          icon={ArrowRightLeft}
          title="You need two accounts"
          description="Add another account before you can transfer money between them."
        />
      ) : (
        <Card>
          <CardHeader title="New transfer" subtitle="Both balances update together, or neither does." />
          <CardBody>
            <form className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit}>
              <Field label="From" htmlFor="from-account" error={fieldErrors.fromAccountId}>
                <Select id="from-account" value={form.fromAccountId} onChange={update('fromAccountId')} disabled={busy}>
                  <option value="">Select account</option>
                  {active.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name} · {formatMoney(account.balance_cents)}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="To" htmlFor="to-account" error={fieldErrors.toAccountId}>
                <Select id="to-account" value={form.toAccountId} onChange={update('toAccountId')} disabled={busy}>
                  <option value="">Select account</option>
                  {active.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name} · {formatMoney(account.balance_cents)}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Amount (RWF)" htmlFor="transfer-amount" error={fieldErrors.amount}>
                <TextInput
                  id="transfer-amount"
                  inputMode="decimal"
                  placeholder="0"
                  value={form.amount}
                  onChange={update('amount')}
                  disabled={busy}
                />
              </Field>

              <Field label="Note" htmlFor="transfer-note" hint="Optional">
                <TextInput
                  id="transfer-note"
                  maxLength={160}
                  placeholder="Rent money, savings..."
                  value={form.note}
                  onChange={update('note')}
                  disabled={busy}
                />
              </Field>

              {error ? (
                <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 sm:col-span-2" role="alert">
                  {error}
                </p>
              ) : null}
              {success ? (
                <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-700 sm:col-span-2" role="status">
                  {success}
                </p>
              ) : null}

              <div className="sm:col-span-2">
                <Button type="submit" icon={ArrowRightLeft} disabled={busy}>
                  {busy ? 'Transferring...' : 'Transfer money'}
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader title="Transfer history" subtitle="Latest 50 transfers" />
        <CardBody>
          {historyQuery.loading ? <p className="text-sm text-slate-500">Loading transfers...</p> : null}
          {historyQuery.error ? (
            <p className="text-sm text-rose-600">{historyQuery.error.message}</p>
          ) : null}
          {!historyQuery.loading && !historyQuery.error && history.length === 0 ? (
            <p className="text-sm text-slate-500">No transfers yet.</p>
          ) : null}
          {!historyQuery.loading && history.length > 0 ? (
            <ul className="divide-y divide-slate-100">
              {history.map((transfer) => (
                <li key={transfer.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {transfer.from_account_name} → {transfer.to_account_name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {transfer.created_at?.replace('T', ' ').slice(0, 16)}
                      {transfer.note ? ` · ${transfer.note}` : ''}
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">{formatMoney(transfer.amount_cents)}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </CardBody>
      </Card>
    </>
  );
}
