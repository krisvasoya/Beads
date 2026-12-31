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
import { getClientEnvironmentStatus } from '@/domain/environment';
import { buildPrintableInvoiceModel } from '@/domain/invoicePrint';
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

  it('rejects missing or service_role environment config', () => {
    expect(getClientEnvironmentStatus({}).isConfigured).toBe(false);
    expect(
      getClientEnvironmentStatus({
        VITE_SUPABASE_URL: 'https://example.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'service_role_leak',
      }).isConfigured,
    ).toBe(false);
    expect(
      getClientEnvironmentStatus({
        VITE_SUPABASE_URL: 'https://example.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'sb_publishable_valid',
      }).isConfigured,
    ).toBe(true);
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

  it('builds customer-facing printable invoice with Grand Total + Words ONLY', async () => {
    const inv = await dbService.createInvoice('user-a', {
      id: null,
      invoiceNumber: 'INV-0001',
      invoiceDate: '2026-12-31',
      customerId: null,
      walkInCustomerName: 'Walk-in Buyer',
      walkInCustomerPhone: null,
      items: [{ itemName: 'Cotton Fabric', quantity: 2, rate: 100000 }],
      paidAmount: 50000,
      notes: 'Deliver by evening',
    });
    const profile = await dbService.updateProfile('user-a', {
      shopName: 'Shayona Enterprise',
      phone: '+919898967433',
      address: 'Ring Road, Surat',
      language: 'en',
    });

    const printable = buildPrintableInvoiceModel(inv, profile, 'en');
    expect(printable.grandTotalPaise).toBe(200000);
    expect(printable.wordsEn).toBe('Two Thousand Rupees Only');
    expect(printable.wordsGu).toBe('બે હજાર રૂપિયા પૂરા');
    expect('paidAmount' in printable).toBe(false);
    expect('remainingAmount' in printable).toBe(false);
  });
});
