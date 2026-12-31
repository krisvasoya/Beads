import { create } from 'zustand';
import { DEFAULT_LOCAL_USER_ID } from '@/services/db.service';
import { PartyType } from '@/types/billing';

export type ActiveRoute =
  | 'dashboard'
  | 'billing'
  | 'invoices'
  | 'customers'
  | 'buyers'
  | 'products'
  | 'expenses'
  | 'settings';

interface WorkspaceState {
  activeUserId: string;
  activeRoute: ActiveRoute;
  selectedCustomerId: string | null;
  selectedBuyerId: string | null;
  selectedInvoiceId: string | null;
  preselectedBillingPartyType: PartyType;
  preselectedBillingPartyId: string | null;
  setActiveRoute: (route: ActiveRoute) => void;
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
