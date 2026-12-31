import { describe, expect, it, beforeEach } from 'vitest';
import {
  computeLineAmountPaise,
  formatCurrency,
  paiseToRupees,
  rupeesToPaise,
} from '@/domain/currency';
import { amountInWords, numberToWordsEn, numberToWordsGu } from '@/domain/numberToWords';
import {
  extract10DigitPhone,
  formatPhoneDisplay,
  isValidIndianMobile,
  normalizePhoneE164,
} from '@/domain/phone';
import { getLocalRuntimeEnvironment } from '@/domain/environment';
import { buildPrintableInvoiceModel } from '@/domain/invoicePrint';
import { formatLocalDate, getDateRange, formatMonthKey } from '@/domain/dateUtils';
import { buyerFormSchema, expenseFormSchema, recordPaymentSchema } from '@/domain/validation';
import { dbService, resetPreviewStoreForTests } from '@/services/db.service';
import { translations } from '@/localization/translations';

describe('Phase 2 Financial Arithmetic & Domain Utilities', () => {
  it('computes fractional quantities in integer paise without floating-point drift', () => {
    expect(rupeesToPaise(33.33)).toBe(3333);
    expect(computeLineAmountPaise(3, 3333)).toBe(9999);
    expect(computeLineAmountPaise(2.5, 3333)).toBe(8333);
    expect(computeLineAmountPaise(1.25, 20000)).toBe(25000);
    expect(paiseToRupees(9999)).toBe(99.99);
    expect(formatCurrency(109900)).toBe('₹1,099.00');
  });

  it('converts Indian currency amounts to English and Gujarati words', () => {
    expect(numberToWordsEn(29500)).toBe('Twenty Nine Thousand Five Hundred Rupees Only');
    expect(numberToWordsGu(29500)).toBe('ઓગણત્રીસ હજાર પાંચસો રૂપિયા પૂરા');
    expect(amountInWords(100000, 'en')).toBe('One Lakh Rupees Only');
  });

  it('validates and normalizes 10-digit Indian mobile numbers', () => {
    expect(isValidIndianMobile('9876543210')).toBe(true);
    expect(isValidIndianMobile('1234567890')).toBe(false);
    expect(normalizePhoneE164('98765 43210')).toBe('+919876543210');
    expect(extract10DigitPhone('+919876543210')).toBe('9876543210');
    expect(formatPhoneDisplay('+919876543210')).toBe('+91 98765 43210');
  });

  it('maintains matching English and Gujarati translation keys', () => {
    expect(Object.keys(translations.gu.billing).sort()).toEqual(
      Object.keys(translations.en.billing).sort(),
    );
    expect(Object.keys(translations.gu.customers).sort()).toEqual(
      Object.keys(translations.en.customers).sort(),
    );
    expect(Object.keys(translations.gu.products).sort()).toEqual(
      Object.keys(translations.en.products).sort(),
    );
  });

  it('reports 100% local offline runtime without any cloud dependency', () => {
    expect(getLocalRuntimeEnvironment()).toEqual({
      mode: 'local-only',
      cloudSyncEnabled: false,
      requiresInternet: false,
      storageEngine: 'sqlite',
    });
  });
});

describe('Phase 2 Repository Invariants (User Isolation, Safe Delete, Print Model)', () => {
  beforeEach(() => {
    resetPreviewStoreForTests();
  });

  it('enforces strict user isolation across customers, products, and invoices', async () => {
    const custA = await dbService.createCustomer('user-a', {
      name: 'User A Customer',
      phone: '+919876543210',
      address: 'Surat',
    });
    await dbService.createProduct('user-a', {
      name: 'Cotton Roll',
      unit: 'meter',
      sellingRate: 12000,
      description: null,
    });
    const invA = await dbService.createInvoice('user-a', {
      id: null,
      invoiceNumber: 'INV-0001',
      invoiceDate: '2026-12-31',
      customerId: custA.id,
      walkInCustomerName: null,
      walkInCustomerPhone: null,
      items: [{ itemName: 'Cotton Roll', quantity: 2, rate: 12000 }],
      paidAmount: 10000,
      notes: null,
    });

    expect(await dbService.listCustomers('user-b')).toHaveLength(0);
    expect(await dbService.listProducts('user-b')).toHaveLength(0);
    await expect(dbService.getInvoiceDetail('user-b', invA.id)).rejects.toThrow('Invoice not found');
    await expect(dbService.deleteCustomer('user-b', custA.id)).rejects.toThrow('Customer not found');
  });

  it('blocks deleting customers with invoices and prevents duplicate invoice numbers', async () => {
    const cust = await dbService.createCustomer('user-a', {
      name: 'Kantibhai',
      phone: null,
      address: null,
    });
    await dbService.createInvoice('user-a', {
      id: null,
      invoiceNumber: 'INV-0001',
      invoiceDate: '2026-12-31',
      customerId: cust.id,
      walkInCustomerName: null,
      walkInCustomerPhone: null,
      items: [{ itemName: 'Silk Saree', quantity: 1, rate: 50000 }],
      paidAmount: 20000,
      notes: null,
    });

    await expect(dbService.deleteCustomer('user-a', cust.id)).rejects.toThrow('existing invoice');
    await expect(
      dbService.createInvoice('user-a', {
        id: null,
        invoiceNumber: 'INV-0001',
        invoiceDate: '2026-12-31',
        customerId: cust.id,
        walkInCustomerName: null,
        walkInCustomerPhone: null,
        items: [{ itemName: 'Another Item', quantity: 1, rate: 1000 }],
        paidAmount: 0,
        notes: null,
      }),
    ).rejects.toThrow('already exists');
  });

  it('builds 100% English-only printable invoice even when UI language is Gujarati', async () => {
    const inv = await dbService.createInvoice('user-a', {
      id: null,
      invoiceNumber: 'INV-0001',
      invoiceDate: '2026-12-31',
      customerId: null,
      walkInCustomerName: 'Walk-in Buyer',
      walkInCustomerPhone: null,
      items: [{ itemName: 'Cotton Fabric', quantity: 3, rate: 10200000 }], // ₹3,06,000.00
      paidAmount: 5000000, // ₹50,000.00
      notes: 'Deliver by evening',
    });
    const profile = await dbService.updateProfile('user-a', {
      shopName: 'Shayona Enterprise',
      phone: '+919898967433',
      address: 'Ring Road, Surat',
      language: 'gu',
    });

    const printable = buildPrintableInvoiceModel(inv, profile, 'gu');
    expect(printable.title).toBe('INVOICE');
    expect(printable.shopName).toBe('SHAYONA BEADS');
    expect(printable.billedToLabel).toBe('BILLED TO');
    expect(printable.totalLabel).toBe('TOTAL');
    expect(printable.grandTotalPaise).toBe(30600000);
    expect('subtitle' in printable).toBe(false);
    expect('notes' in printable).toBe(false);
    expect('thankYouText' in printable).toBe(false);
    expect('signatoryLabel' in printable).toBe(false);
    expect('statusValue' in printable).toBe(false);
    expect('paidAmountPaise' in printable).toBe(false);
    expect('remainingAmountPaise' in printable).toBe(false);
    expect('wordsEn' in printable).toBe(false);
    expect('wordsGu' in printable).toBe(false);
    expect('amountInWordsLabel' in printable).toBe(false);
    // Zero Gujarati Unicode characters & zero repeated Shayona Enterprise title
    const json = JSON.stringify(printable);
    expect(json).not.toMatch(/[\u0A80-\u0AFF]/);
    expect(json).not.toContain('Shayona Enterprise');
  });
});

describe('Phase 3 Domain Utilities, Buyer Isolation, Payments & Expenses', () => {
  beforeEach(() => {
    resetPreviewStoreForTests();
  });

  it('computes local date ranges accurately across TODAY, THIS_WEEK, THIS_MONTH, THIS_YEAR, CUSTOM', () => {
    const wed = new Date(2026, 11, 30); // Dec 30, 2026 (Wednesday)
    expect(formatLocalDate(wed)).toBe('2026-12-30');
    expect(getDateRange('TODAY', undefined, wed)).toEqual({
      startDate: '2026-12-30',
      endDate: '2026-12-30',
    });
    expect(getDateRange('THIS_WEEK', undefined, wed)).toEqual({
      startDate: '2026-12-28',
      endDate: '2027-01-03',
    });
    expect(getDateRange('THIS_MONTH', undefined, wed)).toEqual({
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    });
    expect(getDateRange('THIS_YEAR', undefined, wed)).toEqual({
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    });
    // Auto-swaps reversed custom bounds
    expect(getDateRange('CUSTOM', { from: '2026-12-31', to: '2026-12-01' }, wed)).toEqual({
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    });
    expect(formatMonthKey('2026-12-30')).toBe('2026-12');
  });

  it('validates Buyer, Payment, Expense schemas and keeps EN/GU translation parity', () => {
    expect(buyerFormSchema.safeParse({ name: 'A' }).success).toBe(false);
    expect(buyerFormSchema.safeParse({ name: 'Patel Bros', phone: '9876543210' }).success).toBe(
      true,
    );
    expect(
      recordPaymentSchema.safeParse({ amount_rupees: 0, payment_date: '2026-12-31' }).success,
    ).toBe(false);
    expect(
      expenseFormSchema.safeParse({ expense_date: '2026-12-31', amount_rupees: 250.5 }).success,
    ).toBe(true);

    for (const section of [
      'nav',
      'dashboard',
      'invoices',
      'payments',
      'buyers',
      'expenses',
      'backups',
      'security',
      'settings',
      'common',
    ] as const) {
      expect(Object.keys(translations.gu[section]).sort()).toEqual(
        Object.keys(translations.en[section]).sort(),
      );
    }
  });

  it('reconciles partial/multiple payments, idempotency, buyer isolation & expenses', async () => {
    const cust = await dbService.createCustomer('user-a', {
      name: 'Customer One',
      phone: null,
      address: null,
    });
    const buyer = await dbService.createBuyer('user-a', {
      name: 'Buyer One',
      phone: '+919898900001',
      address: 'Surat',
    });

    const invCust = await dbService.createInvoice('user-a', {
      id: null,
      invoiceNumber: 'INV-0001',
      invoiceDate: '2026-12-10',
      partyType: 'CUSTOMER',
      partyId: cust.id,
      customerId: cust.id,
      walkInCustomerName: null,
      walkInCustomerPhone: null,
      items: [{ itemName: 'Cotton', quantity: 1, rate: 50000 }],
      paidAmount: 10000,
      notes: null,
    });

    const invBuyer = await dbService.createInvoice('user-a', {
      id: null,
      invoiceNumber: 'INV-0002',
      invoiceDate: '2026-12-15',
      partyType: 'BUYER',
      partyId: buyer.id,
      customerId: null,
      walkInCustomerName: null,
      walkInCustomerPhone: null,
      items: [{ itemName: 'Silk Lot', quantity: 2, rate: 40000 }],
      paidAmount: 0,
      notes: null,
    });

    // Strict isolation between customer and buyer ledgers
    const custDetail = await dbService.getCustomerDetail('user-a', cust.id);
    const buyerDetail = await dbService.getBuyerDetail('user-a', buyer.id);
    expect(custDetail.customer.totalAmount).toBe(50000);
    expect(buyerDetail.buyer.totalAmount).toBe(80000);
    expect(buyerDetail.invoices).toHaveLength(1);
    await expect(dbService.deleteBuyer('user-a', buyer.id)).rejects.toThrow('existing invoice');

    // Partial + duplicate idempotent payment + overpayment guard on invCust
    const stablePayId = 'pay-uuid-123';
    const p1 = await dbService.recordPayment('user-a', {
      id: stablePayId,
      invoiceId: invCust.id,
      amount: 15000,
      paymentDate: '2026-12-12',
      notes: 'UPI',
    });
    expect(p1.paidAmount).toBe(25000);
    expect(p1.remainingAmount).toBe(25000);

    // Retry with same UUID does not duplicate
    const replay = await dbService.recordPayment('user-a', {
      id: stablePayId,
      invoiceId: invCust.id,
      amount: 15000,
      paymentDate: '2026-12-12',
      notes: 'UPI',
    });
    expect(replay.payments).toHaveLength(2);
    expect(replay.paidAmount).toBe(25000);

    // Overpayment rejected
    await expect(
      dbService.recordPayment('user-a', {
        invoiceId: invCust.id,
        amount: 25001,
        paymentDate: '2026-12-13',
        notes: null,
      }),
    ).rejects.toThrow('cannot exceed');

    // Full settlement of remaining ₹250
    const settled = await dbService.recordPayment('user-a', {
      invoiceId: invCust.id,
      amount: 25000,
      paymentDate: '2026-12-14',
      notes: 'Cash final',
    });
    expect(settled.remainingAmount).toBe(0);
    expect(settled.payments).toHaveLength(3);

    // Expenses + Dashboard summary
    await dbService.createExpense('user-a', { expenseDate: '2026-12-16', amount: 7500 });
    const summary = await dbService.getDashboardSummary('user-a', '2026-12-01', '2026-12-31');
    expect(summary.totalBilledPaise).toBe(130000);
    expect(summary.totalJamaPaise).toBe(50000);
    expect(summary.totalBakiPaise).toBe(80000);
    expect(summary.totalExpensesPaise).toBe(7500);
    expect(summary.totalInvoicesCount).toBe(2);
    expect(summary.pendingInvoicesCount).toBe(1);
    expect(invBuyer.id).toBeTruthy();
  });
});
