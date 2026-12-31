import { create } from 'zustand';
import { DEFAULT_LOCAL_USER_ID } from '@/services/db.service';
import { LocalOperatorInfo, PartyType } from '@/types/billing';

export type ActiveRoute =
  | 'dashboard'
  | 'billing'
  | 'invoices'
  | 'customers'
  | 'buyers'
  | 'products'
  | 'expenses'
  | 'backups'
  | 'settings';

interface WorkspaceState {
  activeUserId: string;
  activeRoute: ActiveRoute;
  isLocked: boolean;
  activeOperator: LocalOperatorInfo | null;
  selectedCustomerId: string | null;
  selectedBuyerId: string | null;
  selectedInvoiceId: string | null;
  preselectedBillingPartyType: PartyType;
  preselectedBillingPartyId: string | null;
  setActiveRoute: (route: ActiveRoute) => void;
  setLockState: (locked: boolean, operator?: LocalOperatorInfo | null) => void;
  openCustomerDetail: (customerId: string) => void;
  closeCustomerDetail: () => void;
  openBuyerDetail: (buyerId: string) => void;
  closeBuyerDetail: () => void;
  openInvoiceDetail: (invoiceId: string) => void;
  closeInvoiceDetail: () => void;
  startBillingForCustomer: (customerId: string) => void;
  startBillingForParty: (partyType: PartyType, partyId: string) => void;
  clearPreselectedBillingCustomer: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  activeUserId: DEFAULT_LOCAL_USER_ID,
  activeRoute: 'dashboard',
  isLocked: false,
  activeOperator: null,
  selectedCustomerId: null,
  selectedBuyerId: null,
  selectedInvoiceId: null,
  preselectedBillingPartyType: 'CUSTOMER',
  preselectedBillingPartyId: null,
  setActiveRoute: (route) =>
    set({
      activeRoute: route,
      selectedCustomerId: null,
      selectedBuyerId: null,
      selectedInvoiceId: null,
    }),
  setLockState: (locked, operator = null) =>
    set({
      isLocked: locked,
      activeOperator: locked ? null : operator,
    }),
  openCustomerDetail: (customerId) =>
    set({ activeRoute: 'customers', selectedCustomerId: customerId, selectedBuyerId: null }),
  closeCustomerDetail: () => set({ selectedCustomerId: null }),
  openBuyerDetail: (buyerId) =>
    set({ activeRoute: 'buyers', selectedBuyerId: buyerId, selectedCustomerId: null }),
  closeBuyerDetail: () => set({ selectedBuyerId: null }),
  openInvoiceDetail: (invoiceId) =>
    set({ activeRoute: 'invoices', selectedInvoiceId: invoiceId }),
  closeInvoiceDetail: () => set({ selectedInvoiceId: null }),
  startBillingForCustomer: (customerId) =>
    set({
      activeRoute: 'billing',
      selectedCustomerId: null,
      selectedBuyerId: null,
      preselectedBillingPartyType: 'CUSTOMER',
      preselectedBillingPartyId: customerId,
    }),
  startBillingForParty: (partyType, partyId) =>
    set({
      activeRoute: 'billing',
      selectedCustomerId: null,
      selectedBuyerId: null,
      preselectedBillingPartyType: partyType,
      preselectedBillingPartyId: partyId,
    }),
  clearPreselectedBillingCustomer: () =>
    set({ preselectedBillingPartyType: 'CUSTOMER', preselectedBillingPartyId: null }),
}));
