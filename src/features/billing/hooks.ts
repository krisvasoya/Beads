import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dbService } from '@/services/db.service';
import {
  CreateInvoiceInput,
  CustomerInput,
  ProductInput,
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
      void qc.invalidateQueries({ queryKey: ['customers', userId] });
      void qc.invalidateQueries({ queryKey: ['customer-detail', userId] });
    },
  });
}
