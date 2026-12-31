import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dbService } from '@/services/db.service';
import {
  BuyerInput,
  CreateInvoiceInput,
  CustomerInput,
  ExpenseInput,
  InvoiceFilters,
  ProductInput,
  RecordPaymentInput,
  UpdateShopProfileInput,
} from '@/types/billing';

export function useDbStatus() {
  return useQuery({
    queryKey: ['db-status'],
    queryFn: () => dbService.getStatus(),
  });
}

export function useShopProfile(userId: string) {
  return useQuery({
    queryKey: ['shop-profile', userId],
    queryFn: () => dbService.getProfile(userId),
  });
}

export function useUpdateShopProfile(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateShopProfileInput) => dbService.updateProfile(userId, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['shop-profile', userId] });
    },
  });
}

export function useCustomers(userId: string, searchQuery?: string) {
  return useQuery({
    queryKey: ['customers', userId, searchQuery ?? ''],
    queryFn: () => dbService.listCustomers(userId, searchQuery),
  });
}

export function useCustomerDetail(userId: string, customerId: string | null) {
  return useQuery({
    queryKey: ['customer-detail', userId, customerId],
    queryFn: () => dbService.getCustomerDetail(userId, customerId!),
    enabled: Boolean(customerId),
  });
}

export function useCreateCustomer(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CustomerInput) => dbService.createCustomer(userId, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['customers', userId] });
    },
  });
}

export function useUpdateCustomer(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ customerId, input }: { customerId: string; input: CustomerInput }) =>
      dbService.updateCustomer(userId, customerId, input),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: ['customers', userId] });
      void qc.invalidateQueries({ queryKey: ['customer-detail', userId, vars.customerId] });
    },
  });
}

export function useDeleteCustomer(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (customerId: string) => dbService.deleteCustomer(userId, customerId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['customers', userId] });
    },
  });
}

export function useProducts(userId: string, searchQuery?: string) {
  return useQuery({
    queryKey: ['products', userId, searchQuery ?? ''],
    queryFn: () => dbService.listProducts(userId, searchQuery),
  });
}

export function useCreateProduct(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ProductInput) => dbService.createProduct(userId, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['products', userId] });
    },
  });
}

export function useUpdateProduct(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ productId, input }: { productId: string; input: ProductInput }) =>
      dbService.updateProduct(userId, productId, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['products', userId] });
    },
  });
}

export function useDeleteProduct(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (productId: string) => dbService.deleteProduct(userId, productId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['products', userId] });
    },
  });
}

export function useNextInvoiceNumber(userId: string) {
  return useQuery({
    queryKey: ['next-invoice-number', userId],
    queryFn: () => dbService.getNextInvoiceNumber(userId),
  });
}

export function useCreateInvoice(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateInvoiceInput) => dbService.createInvoice(userId, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['next-invoice-number', userId] });
      void qc.invalidateQueries({ queryKey: ['invoices', userId] });
      void qc.invalidateQueries({ queryKey: ['customers', userId] });
      void qc.invalidateQueries({ queryKey: ['customer-detail', userId] });
      void qc.invalidateQueries({ queryKey: ['buyers', userId] });
      void qc.invalidateQueries({ queryKey: ['buyer-detail', userId] });
      void qc.invalidateQueries({ queryKey: ['dashboard', userId] });
    },
  });
}

export function useInvoices(userId: string, filters?: InvoiceFilters) {
  return useQuery({
    queryKey: ['invoices', userId, filters ?? {}],
    queryFn: () => dbService.listInvoices(userId, filters),
  });
}

export function useInvoiceDetail(userId: string, invoiceId: string | null) {
  return useQuery({
    queryKey: ['invoice-detail', userId, invoiceId],
    queryFn: () => dbService.getInvoiceDetail(userId, invoiceId!),
    enabled: Boolean(invoiceId),
  });
}

export function useRecordPayment(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: RecordPaymentInput) => dbService.recordPayment(userId, input),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: ['invoice-detail', userId, vars.invoiceId] });
      void qc.invalidateQueries({ queryKey: ['invoices', userId] });
      void qc.invalidateQueries({ queryKey: ['customers', userId] });
      void qc.invalidateQueries({ queryKey: ['customer-detail', userId] });
      void qc.invalidateQueries({ queryKey: ['buyers', userId] });
      void qc.invalidateQueries({ queryKey: ['buyer-detail', userId] });
      void qc.invalidateQueries({ queryKey: ['dashboard', userId] });
    },
  });
}

export function useBuyers(userId: string, searchQuery?: string) {
  return useQuery({
    queryKey: ['buyers', userId, searchQuery ?? ''],
    queryFn: () => dbService.listBuyers(userId, searchQuery),
  });
}

export function useBuyerDetail(userId: string, buyerId: string | null) {
  return useQuery({
    queryKey: ['buyer-detail', userId, buyerId],
    queryFn: () => dbService.getBuyerDetail(userId, buyerId!),
    enabled: Boolean(buyerId),
  });
}

export function useCreateBuyer(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: BuyerInput) => dbService.createBuyer(userId, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['buyers', userId] });
    },
  });
}

export function useUpdateBuyer(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ buyerId, input }: { buyerId: string; input: BuyerInput }) =>
      dbService.updateBuyer(userId, buyerId, input),
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: ['buyers', userId] });
      void qc.invalidateQueries({ queryKey: ['buyer-detail', userId, vars.buyerId] });
      void qc.invalidateQueries({ queryKey: ['invoices', userId] });
    },
  });
}

export function useDeleteBuyer(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (buyerId: string) => dbService.deleteBuyer(userId, buyerId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['buyers', userId] });
    },
  });
}

export function useExpenses(userId: string, startDate?: string, endDate?: string) {
  return useQuery({
    queryKey: ['expenses', userId, startDate ?? '', endDate ?? ''],
    queryFn: () => dbService.listExpenses(userId, startDate, endDate),
  });
}

export function useCreateExpense(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ExpenseInput) => dbService.createExpense(userId, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['expenses', userId] });
      void qc.invalidateQueries({ queryKey: ['dashboard', userId] });
    },
  });
}

export function useUpdateExpense(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ expenseId, input }: { expenseId: string; input: ExpenseInput }) =>
      dbService.updateExpense(userId, expenseId, input),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['expenses', userId] });
      void qc.invalidateQueries({ queryKey: ['dashboard', userId] });
    },
  });
}

export function useDeleteExpense(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (expenseId: string) => dbService.deleteExpense(userId, expenseId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['expenses', userId] });
      void qc.invalidateQueries({ queryKey: ['dashboard', userId] });
    },
  });
}

export function useDashboardSummary(userId: string, startDate?: string, endDate?: string) {
  return useQuery({
    queryKey: ['dashboard', userId, startDate ?? '', endDate ?? ''],
    queryFn: () => dbService.getDashboardSummary(userId, startDate, endDate),
  });
}

// ==============================================================================
// Phase 4 Local Auth & Backup Hooks
// ==============================================================================

export function useLocalAuthStatus() {
  return useQuery({
    queryKey: ['local-auth-status'],
    queryFn: () => dbService.authGetStatus(),
  });
}

export function useIdleLockMinutes() {
  return useQuery({
    queryKey: ['pref-idle-lock-minutes'],
    queryFn: async () => {
      const val = await dbService.getPreference('local_inactivity_lock_minutes');
      if (val === null) return 10;
      const parsed = parseInt(val, 10);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 10;
    },
  });
}

export function useSetIdleLockMinutes() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (minutes: number) =>
      dbService.setPreference('local_inactivity_lock_minutes', String(minutes)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['pref-idle-lock-minutes'] });
    },
  });
}

export function useEnableAppLock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ displayName, pin }: { displayName: string; pin: string }) =>
      dbService.authEnableLock(displayName, pin),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['local-auth-status'] });
    },
  });
}

export function useDisableAppLock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ownerPin: string) => dbService.authDisableLock(ownerPin),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['local-auth-status'] });
    },
  });
}

export function useCreateLocalOperator() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      ownerPin,
      displayName,
      role,
      pin,
    }: {
      ownerPin: string;
      displayName: string;
      role: 'OWNER' | 'STAFF';
      pin: string;
    }) => dbService.authCreateOperator(ownerPin, displayName, role, pin),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['local-auth-status'] });
    },
  });
}

export function useDeleteLocalOperator() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ ownerPin, operatorId }: { ownerPin: string; operatorId: string }) =>
      dbService.authDeleteOperator(ownerPin, operatorId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['local-auth-status'] });
    },
  });
}

export function useBackupStatus() {
  return useQuery({
    queryKey: ['backup-status'],
    queryFn: () => dbService.backupGetStatus(),
  });
}

export function useBackupDestinations() {
  return useQuery({
    queryKey: ['backup-destinations'],
    queryFn: () => dbService.backupListDestinations(),
  });
}

export function useBackupHistory() {
  return useQuery({
    queryKey: ['backup-history'],
    queryFn: () => dbService.backupListHistory(),
  });
}

export function useDiscoveredBackups() {
  return useQuery({
    queryKey: ['backup-discovered'],
    queryFn: () => dbService.backupScanAvailable(),
  });
}

export function useCreateBackup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (destinationDir?: string | null) => dbService.backupCreate(destinationDir),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['backup-status'] });
      void qc.invalidateQueries({ queryKey: ['backup-history'] });
      void qc.invalidateQueries({ queryKey: ['backup-discovered'] });
    },
  });
}

export function useRestoreBackup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (req: { filePath?: string; fileName?: string; content?: string }) =>
      req.content !== undefined
        ? dbService.backupRestoreContent(req.fileName ?? 'selected.shayonabackup', req.content)
        : dbService.backupRestoreFile(req.filePath!),
    onSuccess: () => {
      void qc.invalidateQueries();
    },
  });
}

// ==============================================================================
// Mobile LAN Sync & Pairing Hooks (Phase 1)
// ==============================================================================

export function useMobileSyncStatus() {
  return useQuery({
    queryKey: ['mobile-sync-status'],
    queryFn: () => dbService.syncGetStatus(),
  });
}

export function useSetMobileSyncEnabled() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => dbService.syncSetEnabled(enabled),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['mobile-sync-status'] });
    },
  });
}

export function usePairMobileDevice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (deviceName: string) => dbService.syncPairNewDevice(deviceName),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['mobile-sync-status'] });
    },
  });
}

export function useRevokeMobileDevice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (deviceId: string) => dbService.syncRevokeDevice(deviceId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['mobile-sync-status'] });
    },
  });
}
