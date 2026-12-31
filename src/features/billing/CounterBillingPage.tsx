import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Check,
  PackagePlus,
  Plus,
  Printer,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import {
  computeLineAmountPaise,
  formatCurrency,
  paiseToRupees,
  rupeesToPaise,
} from '@/domain/currency';
import { formatPhoneDisplay } from '@/domain/phone';
import { counterBillingSchema } from '@/domain/validation';
import {
  useBuyers,
  useCreateInvoice,
  useCustomers,
  useNextInvoiceNumber,
  useProducts,
} from '@/features/billing/hooks';
import { useLanguage } from '@/localization';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { InvoiceDetailRecord, ProductRecord } from '@/types/billing';
import { InvoiceReceiptModal } from '@/components/invoices/InvoiceReceiptModal';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DatePicker } from '@/components/ui/DatePicker';
import { Dropdown, DropdownOption } from '@/components/ui/Dropdown';

const ITEM_UNIT_OPTIONS: DropdownOption[] = [
  { value: 'PCS', label: 'PCS' },
  { value: 'KG', label: 'KG' },
  { value: 'GM', label: 'GM' },
  { value: 'MTR', label: 'MTR' },
  { value: 'BOX', label: 'BOX' },
  { value: 'LTR', label: 'LTR' },
  { value: 'BAG', label: 'BAG' },
];

interface LineItemDraft {
  key: string;
  itemName: string;
  unit: string;
  quantity: string;
  rateRupees: string;
}

function getTodayLocalDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `inv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

interface CounterBillingPageProps {
  onPrintInvoice: (invoice: InvoiceDetailRecord) => void;
  profile: import('@/types/billing').ShopProfile | null;
}

export function CounterBillingPage({ onPrintInvoice, profile }: CounterBillingPageProps) {
  const { t } = useLanguage();
  const activeUserId = useWorkspaceStore((s) => s.activeUserId);
  const preselectedPartyType = useWorkspaceStore((s) => s.preselectedBillingPartyType);
  const preselectedPartyId = useWorkspaceStore((s) => s.preselectedBillingPartyId);
  const clearPreselectedBillingCustomer = useWorkspaceStore(
    (s) => s.clearPreselectedBillingCustomer,
  );

  const { data: nextInvoiceNumber } = useNextInvoiceNumber(activeUserId);
  const { data: customers = [], isLoading: loadingCustomers } = useCustomers(activeUserId);
  const { data: buyers = [], isLoading: loadingBuyers } = useBuyers(activeUserId);
  const { data: products = [] } = useProducts(activeUserId);
  const createInvoiceMutation = useCreateInvoice(activeUserId);

  const draftIdRef = useRef<string>(makeUuid());
  const walkInInputRef = useRef<HTMLInputElement | null>(null);

  const [invoiceNumberOverride, setInvoiceNumberOverride] = useState<string | null>(null);
  const [invoiceDate, setInvoiceDate] = useState(getTodayLocalDate);
  const [partyMode, setPartyMode] = useState<'walkin' | 'customer' | 'buyer'>(() => {
    if (!preselectedPartyId) return 'walkin';
    return preselectedPartyType === 'BUYER' ? 'buyer' : 'customer';
  });
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(() =>
    preselectedPartyId && preselectedPartyType === 'CUSTOMER' ? preselectedPartyId : '',
  );
  const [selectedBuyerId, setSelectedBuyerId] = useState<string>(() =>
    preselectedPartyId && preselectedPartyType === 'BUYER' ? preselectedPartyId : '',
  );
  const [customerSearch, setCustomerSearch] = useState('');
  const [buyerSearch, setBuyerSearch] = useState('');
  const [walkInName, setWalkInName] = useState('');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [items, setItems] = useState<LineItemDraft[]>([
    { key: makeUuid(), itemName: '', unit: 'PCS', quantity: '1', rateRupees: '' },
  ]);
  const [paidAmountInput, setPaidAmountInput] = useState('0');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [savedInvoice, setSavedInvoice] = useState<InvoiceDetailRecord | null>(null);

  const invoiceNumber = invoiceNumberOverride ?? nextInvoiceNumber ?? '';

  useEffect(() => {
    if (preselectedPartyId) {
      clearPreselectedBillingCustomer();
    }
  }, [preselectedPartyId, clearPreselectedBillingCustomer]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers.slice(0, 8);
    return customers
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) || (c.phone ?? '').toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [customers, customerSearch]);

  const filteredBuyers = useMemo(() => {
    const q = buyerSearch.trim().toLowerCase();
    if (!q) return buyers.slice(0, 8);
    return buyers
      .filter(
        (b) =>
          b.name.toLowerCase().includes(q) || (b.phone ?? '').toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [buyers, buyerSearch]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 8);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.unit.toLowerCase().includes(q) ||
          (p.description ?? '').toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [products, productSearch]);

  const lineCalculations = useMemo(() => {
    return items.map((item) => {
      const qty = parseFloat(item.quantity);
      const rateRupees = parseFloat(item.rateRupees);
      const ratePaise = rupeesToPaise(Number.isFinite(rateRupees) ? rateRupees : 0);
      const amountPaise = computeLineAmountPaise(
        Number.isFinite(qty) ? qty : 0,
        ratePaise,
      );
      return { amountPaise, ratePaise };
    });
  }, [items]);

  const grandTotalPaise = useMemo(
    () => lineCalculations.reduce((sum, calc) => sum + calc.amountPaise, 0),
    [lineCalculations],
  );

  const paidPaise = useMemo(() => {
    const val = parseFloat(paidAmountInput);
    if (!Number.isFinite(val) || val < 0) return 0;
    return rupeesToPaise(val);
  }, [paidAmountInput]);

  const remainingBakiPaise = Math.max(0, grandTotalPaise - paidPaise);

  const resetForm = useCallback(() => {
    draftIdRef.current = makeUuid();
    setInvoiceNumberOverride(null);
    setInvoiceDate(getTodayLocalDate());
    setPartyMode('walkin');
    setSelectedCustomerId('');
    setSelectedBuyerId('');
    setCustomerSearch('');
    setBuyerSearch('');
    setWalkInName('');
    setWalkInPhone('');
    setProductSearch('');
    setItems([{ key: makeUuid(), itemName: '', unit: 'PCS', quantity: '1', rateRupees: '' }]);
    setPaidAmountInput('0');
    setNotes('');
    setFormError(null);
    setSavedInvoice(null);
    setTimeout(() => {
      walkInInputRef.current?.focus();
    }, 0);
  }, []);

  const handleAddBlankRow = () => {
    setItems((prev) => [
      ...prev,
      { key: makeUuid(), itemName: '', unit: 'PCS', quantity: '1', rateRupees: '' },
    ]);
  };

  const handleInsertProduct = (product: ProductRecord) => {
    const prodUnit =
      ITEM_UNIT_OPTIONS.find((o) => o.value.toLowerCase() === product.unit.toLowerCase())?.value ??
      'PCS';
    setItems((prev) => {
      // Reuse first empty row if untouched
      const first = prev[0];
      if (
        prev.length === 1 &&
        first &&
        !first.itemName.trim() &&
        !first.rateRupees.trim()
      ) {
        return [
          {
            key: first.key,
            itemName: product.name,
            unit: prodUnit,
            quantity: '1',
            rateRupees: paiseToRupees(product.sellingRate).toFixed(2),
          },
        ];
      }
      return [
        ...prev,
        {
          key: makeUuid(),
          itemName: product.name,
          unit: prodUnit,
          quantity: '1',
          rateRupees: paiseToRupees(product.sellingRate).toFixed(2),
        },
      ];
    });
    setProductSearch('');
  };

  const handleItemChange = (index: number, field: keyof LineItemDraft, value: string) => {
    setItems((prev) => prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row)));
  };

  const handleRemoveRow = (index: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSaveInvoice = useCallback(async () => {
    if (createInvoiceMutation.isPending || savedInvoice) return;
    setFormError(null);

    const parsedItems = items
      .filter((it) => it.itemName.trim() !== '' || it.rateRupees.trim() !== '')
      .map((it) => ({
        item_name: it.itemName.trim(),
        quantity: parseFloat(it.quantity),
        rate_rupees: parseFloat(it.rateRupees),
      }));

    const parsedPaid = paidAmountInput.trim() === '' ? 0 : parseFloat(paidAmountInput);
    const activePartyType = partyMode === 'buyer' ? 'BUYER' : 'CUSTOMER';
    const activePartyId =
      partyMode === 'buyer'
        ? selectedBuyerId
        : partyMode === 'customer'
          ? selectedCustomerId
          : undefined;

    const validation = counterBillingSchema.safeParse({
      invoice_number: invoiceNumber.trim(),
      invoice_date: invoiceDate.trim(),
      party_type: activePartyType,
      party_id: activePartyId || undefined,
      customer_id: partyMode === 'customer' ? selectedCustomerId : undefined,
      walk_in_customer_name: partyMode === 'walkin' ? walkInName.trim() : undefined,
      walk_in_customer_phone:
        partyMode === 'walkin' && walkInPhone.trim() ? walkInPhone.trim() : undefined,
      items: parsedItems,
      paid_amount_rupees: Number.isFinite(parsedPaid) ? parsedPaid : -1,
      notes: notes.trim() || undefined,
    });

    if (!validation.success) {
      setFormError(validation.error.errors[0]?.message ?? t.billing.validationError);
      return;
    }

    const totalCheckPaise = validation.data.items.reduce(
      (sum, it) => sum + computeLineAmountPaise(it.quantity, rupeesToPaise(it.rate_rupees)),
      0,
    );
    const paidCheckPaise = rupeesToPaise(validation.data.paid_amount_rupees);
    if (paidCheckPaise > totalCheckPaise) {
      setFormError(t.billing.paidExceedsTotal);
      return;
    }

    try {
      const created = await createInvoiceMutation.mutateAsync({
        id: draftIdRef.current,
        invoiceNumber: validation.data.invoice_number,
        invoiceDate: validation.data.invoice_date,
        partyType: activePartyType,
        partyId: activePartyId || null,
        customerId: partyMode === 'customer' ? selectedCustomerId : null,
        walkInCustomerName: partyMode === 'walkin' ? walkInName.trim() : null,
        walkInCustomerPhone:
          partyMode === 'walkin' && walkInPhone.trim() ? walkInPhone.trim() : null,
        items: validation.data.items.map((it) => ({
          itemName: it.item_name,
          quantity: it.quantity,
          rate: rupeesToPaise(it.rate_rupees),
        })),
        paidAmount: paidCheckPaise,
        notes: validation.data.notes ?? null,
      });

      setSavedInvoice(created);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save invoice.');
    }
  }, [
    createInvoiceMutation,
    invoiceDate,
    invoiceNumber,
    items,
    notes,
    paidAmountInput,
    partyMode,
    savedInvoice,
    selectedBuyerId,
    selectedCustomerId,
    t.billing.paidExceedsTotal,
    t.billing.validationError,
    walkInName,
    walkInPhone,
  ]);

  // Scoped keyboard shortcuts for counter billing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      const target = e.target as HTMLElement | null;
      const ignoreTarget = Boolean(target?.closest('[data-shortcut-ignore="true"]'));
      const openDialog = document.querySelector('[role="dialog"]');

      if (key === 'n') {
        if (ignoreTarget) return;
        e.preventDefault();
        resetForm();
      } else if (key === 'enter') {
        if (ignoreTarget || openDialog) return;
        e.preventDefault();
        void handleSaveInvoice();
      } else if (key === 'p') {
        if (savedInvoice) {
          e.preventDefault();
          onPrintInvoice(savedInvoice);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveInvoice, onPrintInvoice, resetForm, savedInvoice]);

  const selectedCustomerObj = customers.find((c) => c.id === selectedCustomerId) ?? null;
  const selectedBuyerObj = buyers.find((b) => b.id === selectedBuyerId) ?? null;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Action Header Bar */}
      <Card padding="sm" className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <h1 className="text-lg font-bold">{t.billing.title}</h1>
          <p className="text-xs text-[var(--shayona-text-secondary)]">{t.billing.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<Plus className="h-3.5 w-3.5" />}
            onClick={resetForm}
          >
            {t.billing.newInvoiceShortcut}
          </Button>

          {savedInvoice && (
            <Button
              variant="outline"
              size="sm"
              icon={<Printer className="h-3.5 w-3.5" />}
              onClick={() => onPrintInvoice(savedInvoice)}
            >
              {t.billing.printShortcut}
            </Button>
          )}

          <Button
            variant="primary"
            size="sm"
            icon={<Check className="h-3.5 w-3.5" />}
            disabled={createInvoiceMutation.isPending}
            onClick={() => void handleSaveInvoice()}
          >
            {createInvoiceMutation.isPending ? t.billing.savingBill : t.billing.saveShortcut}
          </Button>
        </div>
      </Card>

      {formError && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)] px-4 py-3 text-sm font-medium text-[var(--shayona-baki)]"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      {/* Top Grid: Invoice Metadata + Customer Selection */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Invoice Meta */}
        <section className="lg:col-span-4 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5 space-y-4">
          <div>
            <label
              htmlFor="invoice-number-input"
              className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
            >
              {t.billing.invoiceNumber} *
            </label>
            <input
              id="invoice-number-input"
              type="text"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumberOverride(e.target.value)}
              placeholder="INV-0001"
              className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
            />
          </div>

          <div>
            <label
              htmlFor="invoice-date-input"
              className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
            >
              {t.billing.invoiceDate} *
            </label>
            <DatePicker
              id="invoice-date-input"
              ariaLabel={t.billing.invoiceDate}
              value={invoiceDate}
              onChange={setInvoiceDate}
              allowClear={false}
            />
          </div>
        </section>

        {/* Party Selection */}
        <section className="lg:col-span-8 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <span className="text-sm font-bold">{t.billing.customerSection}</span>
            <div className="inline-flex rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPartyMode('walkin')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-semibold ${
                  partyMode === 'walkin'
                    ? 'bg-[var(--shayona-surface)] shadow-xs'
                    : 'text-[var(--shayona-text-secondary)]'
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                {t.billing.walkInCustomer}
              </button>
              <button
                type="button"
                onClick={() => setPartyMode('customer')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-semibold ${
                  partyMode === 'customer'
                    ? 'bg-[var(--shayona-surface)] shadow-xs'
                    : 'text-[var(--shayona-text-secondary)]'
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" />
                {t.billing.existingCustomer}
              </button>
              <button
                type="button"
                onClick={() => setPartyMode('buyer')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-semibold ${
                  partyMode === 'buyer'
                    ? 'bg-[var(--shayona-surface)] shadow-xs'
                    : 'text-[var(--shayona-text-secondary)]'
                }`}
              >
                <Building2 className="h-3.5 w-3.5" />
                {t.billing.existingBuyer}
              </button>
            </div>
          </div>

          {partyMode === 'walkin' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="walkin-name-input"
                  className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
                >
                  {t.billing.walkInNameLabel} *
                </label>
                <input
                  id="walkin-name-input"
                  ref={walkInInputRef}
                  type="text"
                  value={walkInName}
                  onChange={(e) => setWalkInName(e.target.value)}
                  placeholder={t.billing.walkInNamePlaceholder}
                  className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
                />
              </div>
              <div>
                <label
                  htmlFor="walkin-phone-input"
                  className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1"
                >
                  {t.billing.walkInPhoneLabel}
                </label>
                <input
                  id="walkin-phone-input"
                  type="text"
                  maxLength={10}
                  value={walkInPhone}
                  onChange={(e) => setWalkInPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder={t.billing.walkInPhonePlaceholder}
                  className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
                />
              </div>
            </div>
          ) : partyMode === 'customer' ? (
            <div className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--shayona-text-muted)]" />
                <input
                  data-shortcut-ignore="true"
                  type="text"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder={t.billing.selectCustomerPlaceholder}
                  className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
                />
              </div>

              {selectedCustomerObj && (
                <div className="flex items-center justify-between rounded-lg border border-[var(--shayona-accent)] bg-[var(--shayona-accent-soft)] px-3 py-2 text-xs">
                  <div>
                    <span className="font-bold">{selectedCustomerObj.name}</span>
                    {selectedCustomerObj.phone && (
                      <span className="ml-2 text-[var(--shayona-text-secondary)]">
                        {formatPhoneDisplay(selectedCustomerObj.phone)}
                      </span>
                    )}
                  </div>
                  <span className="font-semibold text-[var(--shayona-baki)]">
                    Baki: {formatCurrency(selectedCustomerObj.totalBaki)}
                  </span>
                </div>
              )}

              {loadingCustomers ? (
                <p className="text-xs text-[var(--shayona-text-secondary)]">{t.common.loading}</p>
              ) : filteredCustomers.length === 0 ? (
                <p className="text-xs text-[var(--shayona-text-secondary)]">
                  {t.billing.noCustomersMatch}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto">
                  {filteredCustomers.map((cust) => {
                    const active = cust.id === selectedCustomerId;
                    return (
                      <button
                        key={cust.id}
                        type="button"
                        onClick={() => setSelectedCustomerId(cust.id)}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                          active
                            ? 'border-[var(--shayona-accent)] bg-[var(--shayona-accent-soft)]'
                            : 'border-[var(--shayona-border)] hover:bg-[var(--shayona-surface-subtle)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold">{cust.name}</div>
                          <div className="text-[11px] text-[var(--shayona-text-secondary)]">
                            {cust.phone ? formatPhoneDisplay(cust.phone) : '—'}
                          </div>
                        </div>
                        <span className="ml-2 shrink-0 font-semibold tabular-nums">
                          {formatCurrency(cust.totalBaki)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--shayona-text-muted)]" />
                <input
                  data-shortcut-ignore="true"
                  type="text"
                  value={buyerSearch}
                  onChange={(e) => setBuyerSearch(e.target.value)}
                  placeholder={t.billing.selectBuyerPlaceholder}
                  className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
                />
              </div>

              {selectedBuyerObj && (
                <div className="flex items-center justify-between rounded-lg border border-[var(--shayona-accent)] bg-[var(--shayona-accent-soft)] px-3 py-2 text-xs">
                  <div>
                    <span className="font-bold">{selectedBuyerObj.name}</span>
                    {selectedBuyerObj.phone && (
                      <span className="ml-2 text-[var(--shayona-text-secondary)]">
                        {formatPhoneDisplay(selectedBuyerObj.phone)}
                      </span>
                    )}
                  </div>
                  <span className="font-semibold text-[var(--shayona-baki)]">
                    Baki: {formatCurrency(selectedBuyerObj.totalBaki)}
                  </span>
                </div>
              )}

              {loadingBuyers ? (
                <p className="text-xs text-[var(--shayona-text-secondary)]">{t.common.loading}</p>
              ) : filteredBuyers.length === 0 ? (
                <p className="text-xs text-[var(--shayona-text-secondary)]">
                  {t.billing.noBuyersMatch}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto">
                  {filteredBuyers.map((buyer) => {
                    const active = buyer.id === selectedBuyerId;
                    return (
                      <button
                        key={buyer.id}
                        type="button"
                        onClick={() => setSelectedBuyerId(buyer.id)}
                        className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                          active
                            ? 'border-[var(--shayona-accent)] bg-[var(--shayona-accent-soft)]'
                            : 'border-[var(--shayona-border)] hover:bg-[var(--shayona-surface-subtle)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold">{buyer.name}</div>
                          <div className="text-[11px] text-[var(--shayona-text-secondary)]">
                            {buyer.phone ? formatPhoneDisplay(buyer.phone) : '—'}
                          </div>
                        </div>
                        <span className="ml-2 shrink-0 font-semibold tabular-nums">
                          {formatCurrency(buyer.totalBaki)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Product Quick Picker & Line Items */}
      <section className="rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold">
            {t.billing.itemsSection} ({items.length})
          </h2>

          <Button
            variant="secondary"
            size="sm"
            icon={<Plus className="h-3.5 w-3.5" />}
            onClick={handleAddBlankRow}
          >
            {t.billing.addBlankRow}
          </Button>
        </div>

        {/* Product Catalog Quick Search */}
        <div className="rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-surface-subtle)] p-3 space-y-2.5">
          <div className="flex items-center gap-2">
            <PackagePlus className="h-4 w-4 text-[var(--shayona-accent)] shrink-0" />
            <input
              data-shortcut-ignore="true"
              type="text"
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              placeholder={t.billing.searchProductPlaceholder}
              className="w-full rounded-md border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
            />
          </div>

          {products.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {filteredProducts.length === 0 ? (
                <span className="text-xs text-[var(--shayona-text-secondary)]">
                  {t.billing.noProductsMatch}
                </span>
              ) : (
                filteredProducts.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => handleInsertProduct(product)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--shayona-border)] bg-[var(--shayona-surface)] px-2.5 py-1 text-xs hover:border-[var(--shayona-accent)]"
                  >
                    <span className="font-semibold">{product.name}</span>
                    <span className="text-[var(--shayona-text-secondary)]">
                      ({product.unit}) · {formatCurrency(product.sellingRate)}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Editable Items Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-[var(--shayona-border)] text-left text-xs uppercase text-[var(--shayona-text-secondary)]">
                <th className="py-2 pr-2 w-10">{t.billing.colNo}</th>
                <th className="py-2 pr-3">{t.billing.colItem}</th>
                <th className="py-2 pr-3 w-28">Unit</th>
                <th className="py-2 pr-3 w-28">{t.billing.colQty}</th>
                <th className="py-2 pr-3 w-36">{t.billing.colRate}</th>
                <th className="py-2 pr-3 w-36 text-right">{t.billing.colAmount}</th>
                <th className="py-2 w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--shayona-border)]">
              {items.map((item, idx) => {
                const amountPaise = lineCalculations[idx]?.amountPaise ?? 0;
                return (
                  <tr key={item.key}>
                    <td className="py-2 pr-2 text-xs font-semibold text-[var(--shayona-text-secondary)]">
                      {idx + 1}
                    </td>
                    <td className="py-2 pr-3">
                      <input
                        type="text"
                        aria-label={`Item ${idx + 1} description`}
                        value={item.itemName}
                        onChange={(e) => handleItemChange(idx, 'itemName', e.target.value)}
                        placeholder="e.g. Cotton Fabric 40m"
                        className="w-full rounded-md border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <Dropdown
                        size="sm"
                        ariaLabel={`Item ${idx + 1} unit`}
                        value={item.unit}
                        options={ITEM_UNIT_OPTIONS}
                        onChange={(val) => handleItemChange(idx, 'unit', val)}
                        menuMinWidth={110}
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        aria-label={`Item ${idx + 1} quantity`}
                        value={item.quantity}
                        onChange={(e) => handleItemChange(idx, 'quantity', e.target.value)}
                        className="w-full rounded-md border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-2.5 py-1.5 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        aria-label={`Item ${idx + 1} rate`}
                        value={item.rateRupees}
                        onChange={(e) => handleItemChange(idx, 'rateRupees', e.target.value)}
                        placeholder="0.00"
                        className="w-full rounded-md border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-2.5 py-1.5 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
                      />
                    </td>
                    <td className="py-2 pr-3 text-right font-semibold tabular-nums">
                      {formatCurrency(amountPaise)}
                    </td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(idx)}
                        disabled={items.length <= 1}
                        aria-label={t.billing.removeRow}
                        className="rounded p-1.5 text-[var(--shayona-baki)] hover:bg-[var(--shayona-baki-bg)] disabled:opacity-30"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom Summary & Payment Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-6 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5">
          <label
            htmlFor="bill-notes-input"
            className="block text-xs font-semibold text-[var(--shayona-text-secondary)] mb-1.5"
          >
            {t.billing.notesLabel}
          </label>
          <textarea
            id="bill-notes-input"
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t.billing.notesPlaceholder}
            className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
          />
        </section>

        <section className="lg:col-span-6 rounded-xl border border-[var(--shayona-border)] bg-[var(--shayona-surface)] p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--shayona-border)] pb-3">
            <span className="text-sm font-bold">{t.billing.grandTotal}</span>
            <span
              data-testid="billing-grand-total"
              className="text-2xl font-extrabold tabular-nums"
            >
              {formatCurrency(grandTotalPaise)}
            </span>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="initial-paid-input"
                className="text-xs font-semibold text-[var(--shayona-text-secondary)]"
              >
                {t.billing.initialPaidJama}
              </label>
              <div className="flex gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setPaidAmountInput(paiseToRupees(grandTotalPaise).toFixed(2))}
                  className="font-semibold text-[var(--shayona-jama)] hover:underline"
                >
                  {t.billing.fullPaidBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setPaidAmountInput('0')}
                  className="font-semibold text-[var(--shayona-text-secondary)] hover:underline"
                >
                  {t.billing.unpaidBtn}
                </button>
              </div>
            </div>

            <input
              id="initial-paid-input"
              type="number"
              step="0.01"
              min="0"
              value={paidAmountInput}
              onChange={(e) => setPaidAmountInput(e.target.value)}
              className="w-full rounded-lg border border-[var(--shayona-border)] bg-[var(--shayona-input)] px-3 py-2 text-base font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--shayona-accent)]"
            />
          </div>

          <div
            className={`flex items-center justify-between rounded-lg border px-4 py-3 ${
              remainingBakiPaise > 0
                ? 'border-[var(--shayona-baki-border)] bg-[var(--shayona-baki-bg)]'
                : 'border-[var(--shayona-jama-border)] bg-[var(--shayona-jama-bg)]'
            }`}
          >
            <span className="text-sm font-semibold">{t.billing.remainingBaki}</span>
            <span
              data-testid="billing-remaining-baki"
              className={`text-lg font-extrabold tabular-nums ${
                remainingBakiPaise > 0 ? 'text-[var(--shayona-baki)]' : 'text-[var(--shayona-jama)]'
              }`}
            >
              {formatCurrency(remainingBakiPaise)}
            </span>
          </div>

          <button
            type="button"
            disabled={createInvoiceMutation.isPending}
            onClick={() => void handleSaveInvoice()}
            className="w-full rounded-lg bg-[var(--shayona-accent)] py-2.5 text-sm font-bold text-white hover:opacity-90 disabled:opacity-50"
          >
            {createInvoiceMutation.isPending ? t.billing.savingBill : t.billing.saveBillBtn}
          </button>
        </section>
      </div>

      {/* Saved Invoice Receipt Modal */}
      <InvoiceReceiptModal
        invoice={savedInvoice}
        profile={profile}
        onPrint={() => {
          if (savedInvoice) onPrintInvoice(savedInvoice);
        }}
        onNewBill={resetForm}
        onClose={() => setSavedInvoice(null)}
      />
    </div>
  );
}
