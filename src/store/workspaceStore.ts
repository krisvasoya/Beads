import { create } from 'zustand';
import { DEFAULT_LOCAL_USER_ID } from '@/services/db.service';

export type ActiveRoute = 'billing' | 'customers' | 'products' | 'settings';

interface WorkspaceState {
  activeUserId: string;
  activeRoute: ActiveRoute;
  selectedCustomerId: string | null;
  preselectedBillingCustomerId: string | null;
  setActiveRoute: (route: ActiveRoute) => void;
  openCustomerDetail: (customerId: string) => void;
  closeCustomerDetail: () => void;
  startBillingForCustomer: (customerId: string) => void;
  clearPreselectedBillingCustomer: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  activeUserId: DEFAULT_LOCAL_USER_ID,
  activeRoute: 'billing',
  selectedCustomerId: null,
  preselectedBillingCustomerId: null,
  setActiveRoute: (route) =>
    set({
      activeRoute: route,
      selectedCustomerId: route === 'customers' ? null : null,
    }),
  openCustomerDetail: (customerId) =>
    set({ activeRoute: 'customers', selectedCustomerId: customerId }),
  closeCustomerDetail: () => set({ selectedCustomerId: null }),
  startBillingForCustomer: (customerId) =>
    set({
      activeRoute: 'billing',
      selectedCustomerId: null,
      preselectedBillingCustomerId: customerId,
    }),
  clearPreselectedBillingCustomer: () => set({ preselectedBillingCustomerId: null }),
}));
