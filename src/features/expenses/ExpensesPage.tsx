import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Edit3, Plus, RotateCcw, Trash2, Wallet, X } from 'lucide-react';
import { formatCurrency, paiseToRupees, rupeesToPaise } from '@/domain/currency';
import { formatLocalDate } from '@/domain/dateUtils';
import { expenseFormSchema, ExpenseFormValues } from '@/domain/validation';
import {
  useCreateExpense,
  useDeleteExpense,
  useExpenses,
  useUpdateExpense,
} from '@/features/billing/hooks';
import { useLanguage } from '@/localization';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { ExpenseRecord } from '@/types/billing';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';

export function ExpensesPage() {
  const { t } = useLanguage();
  const activeUserId = useWorkspaceStore((s) => s.activeUserId);

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [modalMode, setModalMode] = useState<'add' | 'edit' | null>(null);
  const [editingExpense, setEditingExpense] = useState<ExpenseRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExpenseRecord | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: expenses = [], isLoading, isError, error, refetch } = useExpenses(
    activeUserId,
    fromDate || undefined,
    toDate || undefined,
  );

  const createExpenseMutation = useCreateExpense(activeUserId);
  const updateExpenseMutation = useUpdateExpense(activeUserId);
  const deleteExpenseMutation = useDeleteExpense(activeUserId);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ExpenseFormValues>({
    resolver: zodResolver(expenseFormSchema),
    defaultValues: { expense_date: formatLocalDate(new Date()), amount_rupees: 0 },
  });

  const totalPaise = useMemo(
    () => expenses.reduce((sum, exp) => sum + exp.amount, 0),
    [expenses],
  );

  const openAddModal = () => {
    setActionError(null);
    setEditingExpense(null);
    reset({ expense_date: formatLocalDate(new Date()), amount_rupees: 0 });
    setModalMode('add');
  };

  const openEditModal = (exp: ExpenseRecord) => {
    setActionError(null);
    setEditingExpense(exp);
    reset({
      expense_date: exp.expenseDate,
      amount_rupees: paiseToRupees(exp.amount),
    });
    setModalMode('edit');
  };

  const onSubmitExpense = async (values: ExpenseFormValues) => {
    setActionError(null);
    const payload = {
      expenseDate: values.expense_date.trim(),
      amount: rupeesToPaise(values.amount_rupees),
    };

    try {
      if (modalMode === 'edit' && editingExpense) {
        await updateExpenseMutation.mutateAsync({
          expenseId: editingExpense.id,
          input: payload,
        });
      } else {
        await createExpenseMutation.mutateAsync(payload);
      }
      setModalMode(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save expense.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setActionError(null);
    try {
      await deleteExpenseMutation.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete expense.');
      setDeleteTarget(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-5 py-4">
        <div>
          <h1 className="text-lg font-bold">{t.expenses.title}</h1>
          <p className="text-xs text-[var(--shayona-text-secondary)]">{t.expenses.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--shayona-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
        >
          <Plus className="h-3.5 w-3.5" />
          {t.expenses.addExpenseBtn}
        </button>
      </div>

      {/* Filters + Total Banner */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
        <div className="md:col-span-7 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-4 py-3 text-xs">
          <label className="flex items-center gap-1.5">
            <span className="text-[var(--shayona-text-secondary)]">{t.expenses.fromDate}</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-2.5 py-1.5"
            />
          </label>
          <label className="flex items-center gap-1.5">
            <span className="text-[var(--shayona-text-secondary)]">{t.expenses.toDate}</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-2.5 py-1.5"
            />
          </label>
          {(fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                setFromDate('');
                setToDate('');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--shayona-border)] px-2.5 py-1.5 font-medium hover:bg-[var(--shayona-surface-subtle)]"
            >
              <RotateCcw className="h-3 w-3" />
              {t.expenses.clearFilters}
            </button>
          )}
        </div>

        <div className="md:col-span-5 flex items-center justify-between rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-expense-bg)] px-5 py-3">
          <div>
            <div className="text-xs font-medium text-[var(--shayona-expense)]">
              {t.expenses.totalExpenses}
            </div>
            <div className="text-xs text-[var(--shayona-text-secondary)]">
              {expenses.length} {t.expenses.expenseCount}
            </div>
          </div>
          <div className="text-xl font-extrabold text-[var(--shayona-expense)] tabular-nums">
            {formatCurrency(totalPaise)}
          </div>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] px-4 py-3 text-sm text-[var(--shayona-baki)]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {isError ? (
        <div className="rounded-xl border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] p-5 text-sm text-[var(--shayona-baki)] flex items-center justify-between">
          <span>{error instanceof Error ? error.message : 'Failed to load expenses.'}</span>
          <button type="button" onClick={() => void refetch()} className="font-semibold underline">
            {t.common.retry}
          </button>
        </div>
      ) : isLoading ? (
        <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-10 text-center text-sm text-[var(--shayona-text-secondary)]">
          {t.common.loading}
        </div>
      ) : expenses.length === 0 ? (
        <div className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-12 text-center">
          <Wallet className="mx-auto h-10 w-10 text-[var(--shayona-text-muted)]" />
          <h2 className="mt-3 text-base font-bold">{t.expenses.emptyTitle}</h2>
          <p className="mt-1 text-xs text-[var(--shayona-text-secondary)]">
            {t.expenses.emptySubtitle}
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)]">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] text-xs uppercase text-[var(--shayona-text-secondary)]">
                <th className="px-4 py-3">{t.expenses.dateLabel}</th>
                <th className="px-4 py-3 text-right">{t.expenses.amountLabel}</th>
                <th className="px-4 py-3 text-right">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--shayona-border)]">
              {expenses.map((exp) => (
                <tr key={exp.id} className="hover:bg-[var(--shayona-surface-subtle)]">
                  <td className="px-4 py-3 font-medium">{exp.expenseDate}</td>
                  <td className="px-4 py-3 text-right font-bold text-[var(--shayona-expense)] tabular-nums">
                    {formatCurrency(exp.amount)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(exp)}
                        aria-label={`Edit expense ${exp.expenseDate}`}
                        className="rounded-lg border border-[var(--shayona-border)] p-1.5 hover:bg-[var(--shayona-surface)]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(exp)}
                        aria-label={`Delete expense ${exp.expenseDate}`}
                        className="rounded-lg border border-[var(--shayona-baki-border)] p-1.5 text-[var(--shayona-baki)] hover:bg-[var(--shayona-baki-bg)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit Expense Modal */}
      {modalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="expense-modal-title"
        >
          <div className="w-full max-w-sm rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] shadow-xl">
            <div className="flex items-center justify-between border-b border-[var(--shayona-border)] px-5 py-4">
              <h2 id="expense-modal-title" className="text-base font-bold">
                {modalMode === 'edit' ? t.expenses.editExpenseTitle : t.expenses.addExpenseTitle}
              </h2>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded-lg p-1 text-[var(--shayona-text-secondary)] hover:bg-[var(--shayona-surface-subtle)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit(onSubmitExpense)} className="p-5 space-y-4">
              <div>
                <label
                  htmlFor="expense-date-input"
                  className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
                >
                  {t.expenses.dateLabel}
                </label>
                <input
                  id="expense-date-input"
                  type="date"
                  {...register('expense_date')}
                  className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
                />
                {errors.expense_date && (
                  <p className="mt-1 text-xs text-[var(--shayona-baki)]">
                    {errors.expense_date.message}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="expense-amount-input"
                  className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
                >
                  {t.expenses.amountLabel}
                </label>
                <input
                  id="expense-amount-input"
                  type="number"
                  step="0.01"
                  min="0.01"
                  {...register('amount_rupees', { valueAsNumber: true })}
                  className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
                />
                {errors.amount_rupees && (
                  <p className="mt-1 text-xs text-[var(--shayona-baki)]">
                    {errors.amount_rupees.message}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="rounded-lg border border-[var(--shayona-border)] px-4 py-2 text-xs font-semibold hover:bg-[var(--shayona-surface-subtle)]"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-lg bg-[var(--shayona-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  {modalMode === 'edit' ? t.expenses.updateExpenseBtn : t.expenses.saveExpenseBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t.expenses.deleteConfirmTitle}
        message={t.expenses.deleteConfirmBody
          .replace('{date}', deleteTarget?.expenseDate ?? '')
          .replace(
            '{amount}',
            deleteTarget ? paiseToRupees(deleteTarget.amount).toFixed(2) : '0.00',
          )}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        destructive
        loading={deleteExpenseMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
