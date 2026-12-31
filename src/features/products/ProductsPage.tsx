import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Edit3, Package, Plus, Search, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Dropdown, DropdownOption } from '@/components/ui/Dropdown';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { formatCurrency, paiseToRupees, rupeesToPaise } from '@/domain/currency';
import { productFormSchema, ProductFormValues } from '@/domain/validation';
import {
  useCreateProduct,
  useDeleteProduct,
  useProducts,
  useUpdateProduct,
} from '@/features/billing/hooks';
import { useLanguage } from '@/localization';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { ProductRecord } from '@/types/billing';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';

const PRODUCT_UNIT_PRESETS: DropdownOption[] = [
  { value: 'PCS', label: 'PCS', description: 'Pieces / Units' },
  { value: 'KG', label: 'KG', description: 'Kilograms' },
  { value: 'GM', label: 'GM', description: 'Grams' },
  { value: 'MTR', label: 'MTR', description: 'Meters' },
  { value: 'BOX', label: 'BOX', description: 'Boxes / Cartons' },
  { value: 'LTR', label: 'LTR', description: 'Liters' },
  { value: 'BAG', label: 'BAG', description: 'Bags / Sacks' },
];

export function ProductsPage() {
  const { t } = useLanguage();
  const activeUserId = useWorkspaceStore((s) => s.activeUserId);

  const [searchQuery, setSearchQuery] = useState('');
  const [modalMode, setModalMode] = useState<'add' | 'edit' | null>(null);
  const [editingProduct, setEditingProduct] = useState<ProductRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProductRecord | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: products = [], isLoading, isError, error, refetch } = useProducts(
    activeUserId,
    searchQuery,
  );
  const createProductMutation = useCreateProduct(activeUserId);
  const updateProductMutation = useUpdateProduct(activeUserId);
  const deleteProductMutation = useDeleteProduct(activeUserId);

  const {
    register,
    control,
    setValue,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: { name: '', unit: 'PCS', selling_rate_rupees: 0, description: '' },
  });

  const watchedUnit = useWatch({ control, name: 'unit' }) || 'PCS';
  const normalizedUnitValue =
    PRODUCT_UNIT_PRESETS.find((o) => o.value.toLowerCase() === watchedUnit.toLowerCase())?.value ??
    watchedUnit;
  const unitOptions: DropdownOption[] = PRODUCT_UNIT_PRESETS.some(
    (o) => o.value === normalizedUnitValue,
  )
    ? PRODUCT_UNIT_PRESETS
    : [...PRODUCT_UNIT_PRESETS, { value: normalizedUnitValue, label: normalizedUnitValue }];

  const openAddModal = () => {
    setActionError(null);
    setEditingProduct(null);
    reset({ name: '', unit: 'PCS', selling_rate_rupees: 0, description: '' });
    setModalMode('add');
  };

  const openEditModal = (product: ProductRecord) => {
    setActionError(null);
    setEditingProduct(product);
    reset({
      name: product.name,
      unit: product.unit,
      selling_rate_rupees: paiseToRupees(product.sellingRate),
      description: product.description ?? '',
    });
    setModalMode('edit');
  };

  const onSubmitProduct = async (values: ProductFormValues) => {
    setActionError(null);
    const payload = {
      name: values.name.trim(),
      unit: values.unit.trim(),
      sellingRate: rupeesToPaise(values.selling_rate_rupees),
      description: values.description?.trim() ? values.description.trim() : null,
    };

    try {
      if (modalMode === 'edit' && editingProduct) {
        await updateProductMutation.mutateAsync({
          productId: editingProduct.id,
          input: payload,
        });
      } else {
        await createProductMutation.mutateAsync(payload);
      }
      setModalMode(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save product.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setActionError(null);
    try {
      await deleteProductMutation.mutateAsync(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete product.');
      setDeleteTarget(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <Card className="flex flex-wrap items-center justify-between gap-3 px-5 py-4" padding="none">
        <div>
          <h1 className="text-lg font-bold">{t.products.title}</h1>
          <p className="text-xs text-[var(--shayona-text-secondary)]">{t.products.subtitle}</p>
        </div>

        <Button
          variant="primary"
          size="md"
          icon={<Plus className="h-3.5 w-3.5" />}
          onClick={openAddModal}
        >
          {t.products.addProductBtn}
        </Button>
      </Card>

      {actionError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] px-4 py-3 text-sm text-[var(--shayona-baki)]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--shayona-text-muted)]" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t.products.searchPlaceholder}
          className="w-full rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] pl-9 pr-3 py-2 text-sm text-[var(--shayona-text)] placeholder:text-[var(--shayona-text-muted)]"
        />
      </div>

      {isLoading ? (
        <TableSkeleton rows={5} />
      ) : isError ? (
        <div className="rounded-xl border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] p-6 text-center text-sm text-[var(--shayona-baki)]">
          <p>{error instanceof Error ? error.message : 'Failed to load products.'}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
            className="mt-3"
          >
            {t.common.retry}
          </Button>
        </div>
      ) : products.length === 0 ? (
        <Card padding="lg" className="text-center">
          <Package className="mx-auto h-10 w-10 text-[var(--shayona-text-muted)]" />
          <h2 className="mt-3 text-base font-bold">{t.products.emptyTitle}</h2>
          <p className="mt-1 text-sm text-[var(--shayona-text-secondary)]">
            {t.products.emptySubtitle}
          </p>
          <Button
            variant="primary"
            size="md"
            icon={<Plus className="h-3.5 w-3.5" />}
            onClick={openAddModal}
            className="mt-4"
          >
            {t.products.addProductBtn}
          </Button>
        </Card>
      ) : (
        <Card padding="none" className="overflow-hidden">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] text-xs uppercase text-[var(--shayona-text-secondary)]">
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Unit</th>
                <th className="px-4 py-3 text-right">Default Rate</th>
                <th className="px-4 py-3 text-right">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--shayona-border)]">
              {products.map((product) => (
                <tr key={product.id} className="hover:bg-[var(--shayona-surface-subtle)]/60">
                  <td className="px-4 py-3">
                    <div className="font-semibold">{product.name}</div>
                    {product.description && (
                      <div className="text-xs text-[var(--shayona-text-secondary)]">
                        {product.description}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[var(--shayona-text-secondary)]">{product.unit}</td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums">
                    {formatCurrency(product.sellingRate)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(product)}
                        aria-label={`Edit ${product.name}`}
                        className="rounded p-1.5 text-[var(--shayona-text-secondary)] hover:bg-[var(--shayona-surface-subtle)]"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(product)}
                        aria-label={`Delete ${product.name}`}
                        className="rounded p-1.5 text-[var(--shayona-baki)] hover:bg-[var(--shayona-baki-bg)]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {modalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-modal-title"
        >
          <div className="shayona-popup-enter w-full max-w-md rounded-2xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-6 shadow-[var(--shayona-shadow-popup)]">
            <div className="flex items-center justify-between mb-4">
              <h2 id="product-modal-title" className="text-base font-bold">
                {modalMode === 'edit' ? t.products.editProductTitle : t.products.addProductTitle}
              </h2>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded p-1 hover:bg-[var(--shayona-surface-subtle)]"
                aria-label={t.common.cancel}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit(onSubmitProduct)} className="space-y-4">
              <div>
                <label
                  htmlFor="prod-name-input"
                  className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
                >
                  {t.products.nameLabel}
                </label>
                <input
                  id="prod-name-input"
                  type="text"
                  {...register('name')}
                  className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
                />
                {errors.name && (
                  <p className="mt-1 text-xs text-[var(--shayona-baki)]">{errors.name.message}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="prod-unit-input"
                    className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
                  >
                    {t.products.unitLabel}
                  </label>
                  <Dropdown
                    id="prod-unit-input"
                    ariaLabel={t.products.unitLabel}
                    value={normalizedUnitValue}
                    options={unitOptions}
                    onChange={(val) => setValue('unit', val, { shouldValidate: true })}
                  />
                  {errors.unit && (
                    <p className="mt-1 text-xs text-[var(--shayona-baki)]">{errors.unit.message}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="prod-rate-input"
                    className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
                  >
                    {t.products.rateLabel}
                  </label>
                  <input
                    id="prod-rate-input"
                    type="number"
                    step="0.01"
                    min="0"
                    {...register('selling_rate_rupees', { valueAsNumber: true })}
                    className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
                  />
                  {errors.selling_rate_rupees && (
                    <p className="mt-1 text-xs text-[var(--shayona-baki)]">
                      {errors.selling_rate_rupees.message}
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label
                  htmlFor="prod-desc-input"
                  className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
                >
                  {t.products.descLabel}
                </label>
                <textarea
                  id="prod-desc-input"
                  rows={2}
                  {...register('description')}
                  className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="rounded-lg border border-[var(--shayona-border)] px-4 py-2 text-sm font-medium hover:bg-[var(--shayona-surface-subtle)]"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-lg bg-[var(--shayona-accent)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                >
                  {modalMode === 'edit' ? t.products.updateProductBtn : t.products.saveProductBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t.products.deleteConfirmTitle}
        message={t.products.deleteConfirmBody.replace('{name}', deleteTarget?.name ?? '')}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        destructive
        loading={deleteProductMutation.isPending}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
