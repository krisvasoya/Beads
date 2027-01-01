import type {
  DashboardSummaryData,
  InvoiceListRow,
  PartySummaryRow,
  PartyType,
  RecentPaymentView,
  SyncSnapshot,
} from '../types/sync';

function inDateRange(date: string, startDate?: string, endDate?: string): boolean {
  if (startDate && date < startDate) return false;
  if (endDate && date > endDate) return false;
  return true;
}

/**
 * Pure reference aggregation matching desktop Rust `get_dashboard_summary` and party ledgers.
 * Every monetary calculation uses integer paise.
 */
export function computeDashboardFromSnapshot(
  snapshot: SyncSnapshot,
  startDate?: string,
  endDate?: string,
): DashboardSummaryData {
  const customerMap = new Map(snapshot.customers.map((c) => [c.id, c]));
  const buyerMap = new Map(snapshot.buyers.map((b) => [b.id, b]));

  const filteredInvoices = snapshot.invoices
    .filter((inv) => inDateRange(inv.invoiceDate, startDate, endDate))
    .sort((a, b) =>
      b.invoiceDate.localeCompare(a.invoiceDate) || b.createdAt.localeCompare(a.createdAt),
    );

  const filteredExpenses = snapshot.expenses.filter((exp) =>
    inDateRange(exp.expenseDate, startDate, endDate),
  );

  let totalBilledPaise = 0;
  let totalJamaPaise = 0;
  let totalBakiPaise = 0;
  let paidBillsCount = 0;
  let pendingBillsCount = 0;

  const recentInvoices: InvoiceListRow[] = [];

  for (const inv of filteredInvoices) {
    totalBilledPaise += Math.trunc(inv.totalAmount);
    totalJamaPaise += Math.trunc(inv.paidAmount);
    totalBakiPaise += Math.trunc(inv.remainingAmount);

    if (inv.paidAmount > 0) {
      paidBillsCount += 1;
    }
    if (inv.remainingAmount > 0) {
      pendingBillsCount += 1;
    }

    if (recentInvoices.length < 10) {
      const isBuyer = inv.partyType === 'BUYER';
      const party = isBuyer ? buyerMap.get(inv.partyId) : customerMap.get(inv.partyId);
      recentInvoices.push({
        ...inv,
        partyName: party?.name ?? (isBuyer ? 'Buyer' : 'Customer'),
        partyPhone: party?.phone ?? null,
        outboxStatus: null,
        notOnLaptop: false,
      });
    }
  }

  const totalExpensesPaise = filteredExpenses.reduce(
    (sum, exp) => sum + Math.trunc(exp.amount),
    0,
  );

  const invoiceMap = new Map(snapshot.invoices.map((i) => [i.id, i]));
  const recentPayments: RecentPaymentView[] = snapshot.payments
    .filter((p) => invoiceMap.has(p.invoiceId) && inDateRange(p.paymentDate, startDate, endDate))
    .sort((a, b) =>
      b.paymentDate.localeCompare(a.paymentDate) || b.createdAt.localeCompare(a.createdAt),
    )
    .slice(0, 10)
    .map((p) => {
      const inv = invoiceMap.get(p.invoiceId)!;
      const partyType: PartyType = inv.partyType === 'BUYER' ? 'BUYER' : 'CUSTOMER';
      const party = partyType === 'BUYER' ? buyerMap.get(inv.partyId) : customerMap.get(inv.partyId);
      return {
        id: p.id,
        invoiceId: p.invoiceId,
        invoiceNumber: inv.invoiceNumber,
        partyType,
        partyName: party?.name ?? (partyType === 'BUYER' ? 'Buyer' : 'Customer'),
        amount: Math.trunc(p.amount),
        paymentDate: p.paymentDate,
        notes: p.notes,
        createdAt: p.createdAt,
        outboxStatus: null,
        notOnLaptop: false,
      };
    });

  return {
    totalBilledPaise,
    totalJamaPaise,
    totalBakiPaise,
    totalExpensesPaise,
    totalInvoicesCount: filteredInvoices.length,
    paidBillsCount,
    pendingBillsCount,
    customersCount: snapshot.customers.length,
    buyersCount: snapshot.buyers.length,
    productsCount: snapshot.products.length,
    recentInvoices,
    recentPayments,
  };
}

export function computePartySummariesFromSnapshot(
  snapshot: SyncSnapshot,
  partyType: PartyType,
): PartySummaryRow[] {
  const source = partyType === 'CUSTOMER' ? snapshot.customers : snapshot.buyers;
  const stats = new Map<
    string,
    { totalBills: number; totalAmount: number; totalJama: number; totalBaki: number }
  >();

  for (const inv of snapshot.invoices) {
    if (inv.partyType !== partyType) continue;
    const prev = stats.get(inv.partyId) ?? {
      totalBills: 0,
      totalAmount: 0,
      totalJama: 0,
      totalBaki: 0,
    };
    prev.totalBills += 1;
    prev.totalAmount += Math.trunc(inv.totalAmount);
    prev.totalJama += Math.trunc(inv.paidAmount);
    prev.totalBaki += Math.trunc(inv.remainingAmount);
    stats.set(inv.partyId, prev);
  }

  return [...source]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => {
      const s = stats.get(p.id) ?? {
        totalBills: 0,
        totalAmount: 0,
        totalJama: 0,
        totalBaki: 0,
      };
      return {
        id: p.id,
        partyType,
        name: p.name,
        phone: p.phone,
        address: p.address,
        ...s,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      };
    });
}
