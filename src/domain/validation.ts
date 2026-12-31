import { z } from 'zod';
import { isValidIndianMobile } from './phone';

export const customerFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Customer name is required.')
    .min(2, 'Customer name must be at least 2 characters.')
    .max(100, 'Customer name cannot exceed 100 characters.'),
  phone: z
    .string()
    .trim()
    .optional()
    .refine((val) => !val || isValidIndianMobile(val), {
      message: 'Please enter a valid 10-digit Indian mobile number.',
    }),
  address: z.string().trim().max(250, 'Address cannot exceed 250 characters.').optional(),
});

export type CustomerFormValues = z.infer<typeof customerFormSchema>;

export const productFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Product name is required.')
    .max(150, 'Product name cannot exceed 150 characters.'),
  unit: z
    .string()
    .trim()
    .min(1, 'Unit is required.')
    .max(30, 'Unit cannot exceed 30 characters.'),
  selling_rate_rupees: z
    .number({ invalid_type_error: 'Selling rate must be a valid number.' })
    .nonnegative('Selling rate cannot be negative.')
    .max(10000000, 'Selling rate is too large.'),
  description: z.string().trim().max(250, 'Description cannot exceed 250 characters.').optional(),
});

export type ProductFormValues = z.infer<typeof productFormSchema>;

export const billingItemSchema = z.object({
  item_name: z
    .string()
    .trim()
    .min(1, 'Item name is required.')
    .max(150, 'Item name cannot exceed 150 characters.'),
  quantity: z
    .number({ invalid_type_error: 'Quantity must be a valid number.' })
    .positive('Quantity must be greater than 0.')
    .max(100000, 'Quantity is too large.'),
  rate_rupees: z
    .number({ invalid_type_error: 'Rate must be a valid number.' })
    .nonnegative('Rate cannot be negative.')
    .max(10000000, 'Rate is too large.'),
});

export const counterBillingSchema = z
  .object({
    invoice_number: z
      .string()
      .trim()
      .min(1, 'Invoice number is required.')
      .max(50, 'Invoice number cannot exceed 50 characters.'),
    invoice_date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Invoice date must be YYYY-MM-DD.'),
    party_type: z.enum(['CUSTOMER', 'BUYER']).optional(),
    party_id: z.string().trim().optional(),
    customer_id: z.string().trim().optional(),
    walk_in_customer_name: z.string().trim().max(100).optional(),
    walk_in_customer_phone: z
      .string()
      .trim()
      .optional()
      .refine((val) => !val || isValidIndianMobile(val), {
        message: 'Walk-in mobile must be a valid 10-digit Indian mobile number.',
      }),
    items: z.array(billingItemSchema).min(1, 'At least one line item is required on the bill.'),
    paid_amount_rupees: z
      .number({ invalid_type_error: 'Paid amount must be a valid number.' })
      .nonnegative('Paid amount cannot be negative.'),
    notes: z.string().trim().max(500, 'Notes cannot exceed 500 characters.').optional(),
  })
  .refine(
    (data) => {
      if (data.party_type === 'BUYER') {
        return Boolean(data.party_id?.trim());
      }
      return (
        Boolean(data.party_id?.trim()) ||
        Boolean(data.customer_id?.trim()) ||
        Boolean(data.walk_in_customer_name?.trim())
      );
    },
    {
      message: 'Please select a party or enter a walk-in customer name.',
      path: ['walk_in_customer_name'],
    },
  );

export type CounterBillingFormValues = z.infer<typeof counterBillingSchema>;

export const buyerFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Buyer name is required.')
    .min(2, 'Buyer name must be at least 2 characters.')
    .max(100, 'Buyer name cannot exceed 100 characters.'),
  phone: z
    .string()
    .trim()
    .optional()
    .refine((val) => !val || isValidIndianMobile(val), {
      message: 'Please enter a valid 10-digit Indian mobile number.',
    }),
  address: z.string().trim().max(250, 'Address cannot exceed 250 characters.').optional(),
});

export type BuyerFormValues = z.infer<typeof buyerFormSchema>;

export const recordPaymentSchema = z.object({
  amount_rupees: z
    .number({ invalid_type_error: 'Payment amount must be a valid number.' })
    .positive('Payment amount must be greater than 0.')
    .max(100000000, 'Payment amount is too large.'),
  payment_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Payment date must be YYYY-MM-DD.'),
  notes: z.string().trim().max(250, 'Notes cannot exceed 250 characters.').optional(),
});

export type RecordPaymentFormValues = z.infer<typeof recordPaymentSchema>;

export const expenseFormSchema = z.object({
  expense_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expense date must be YYYY-MM-DD.'),
  amount_rupees: z
    .number({ invalid_type_error: 'Expense amount must be a valid number.' })
    .positive('Expense amount must be greater than 0.')
    .max(100000000, 'Expense amount is too large.'),
});

export type ExpenseFormValues = z.infer<typeof expenseFormSchema>;

export const shopProfileSchema = z.object({
  shop_name: z
    .string()
    .trim()
    .min(2, 'Shop name must be at least 2 characters.')
    .max(100, 'Shop name cannot exceed 100 characters.'),
  phone: z
    .string()
    .trim()
    .optional()
    .refine((val) => !val || isValidIndianMobile(val), {
      message: 'Please enter a valid 10-digit Indian mobile number.',
    }),
  address: z.string().trim().max(300, 'Address cannot exceed 300 characters.').optional(),
});

export type ShopProfileFormValues = z.infer<typeof shopProfileSchema>;
