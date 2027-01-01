import React from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card, EmptyState, FilterChip, SearchField, StatusBadge } from '../components/UiPrimitives';
import { formatCurrency } from '../domain/currency';
import { formatDisplayDate } from '../domain/dateUtils';
import type { MobileTranslation } from '../localization/translations';
import type { ShayonaPalette } from '../theme/tokens';
import type { InvoiceListRow, PartyType } from '../types/sync';

interface InvoicesScreenProps {
  invoices: InvoiceListRow[];
  search: string;
  onSearchChange: (text: string) => void;
  partyFilter: 'ALL' | PartyType;
  onPartyFilterChange: (val: 'ALL' | PartyType) => void;
  statusFilter: 'ALL' | 'PAID' | 'BAKI';
  onStatusFilterChange: (val: 'ALL' | 'PAID' | 'BAKI') => void;
  onSelectInvoice: (invoiceId: string) => void;
  palette: ShayonaPalette;
  t: MobileTranslation;
}

export function InvoicesScreen({
  invoices,
  search,
  onSearchChange,
  partyFilter,
  onPartyFilterChange,
  statusFilter,
  onStatusFilterChange,
  onSelectInvoice,
  palette,
  t,
}: InvoicesScreenProps) {
  let totalBilled = 0;
  let totalJama = 0;
  let totalBaki = 0;
  for (const inv of invoices) {
    totalBilled += inv.totalAmount;
    totalJama += inv.paidAmount;
    totalBaki += inv.remainingAmount;
  }

  return (
    <View style={styles.container}>
      <View style={styles.controls}>
        <Text style={[styles.heading, { color: palette.text }]}>{t.invoices.title}</Text>
        <SearchField
          value={search}
          onChangeText={onSearchChange}
          placeholder={t.invoices.searchPlaceholder}
          palette={palette}
        />

        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <FilterChip
            label={t.invoices.allParties}
            active={partyFilter === 'ALL'}
            onPress={() => onPartyFilterChange('ALL')}
            palette={palette}
          />
          <FilterChip
            label={t.invoices.customersOnly}
            active={partyFilter === 'CUSTOMER'}
            onPress={() => onPartyFilterChange('CUSTOMER')}
            palette={palette}
          />
          <FilterChip
            label={t.invoices.buyersOnly}
            active={partyFilter === 'BUYER'}
            onPress={() => onPartyFilterChange('BUYER')}
            palette={palette}
          />
          <FilterChip
            label={t.invoices.allStatus}
            active={statusFilter === 'ALL'}
            onPress={() => onStatusFilterChange('ALL')}
            palette={palette}
          />
          <FilterChip
            label={t.invoices.paidOnly}
            active={statusFilter === 'PAID'}
            onPress={() => onStatusFilterChange('PAID')}
            palette={palette}
          />
          <FilterChip
            label={t.invoices.bakiOnly}
            active={statusFilter === 'BAKI'}
            onPress={() => onStatusFilterChange('BAKI')}
            palette={palette}
          />
        </ScrollView>

        <Card palette={palette} style={styles.summaryStrip}>
          <View style={styles.summaryItem}>
            <Text style={[styles.summaryLbl, { color: palette.textSecondary }]}>
              {t.common.billed}
            </Text>
            <Text style={[styles.summaryVal, { color: palette.text }]}>
              {formatCurrency(totalBilled)}
            </Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={[styles.summaryLbl, { color: palette.jama }]}>{t.common.jama}</Text>
            <Text style={[styles.summaryVal, { color: palette.jama }]}>
              {formatCurrency(totalJama)}
            </Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={[styles.summaryLbl, { color: palette.baki }]}>{t.common.baki}</Text>
            <Text style={[styles.summaryVal, { color: palette.baki }]}>
              {formatCurrency(totalBaki)}
            </Text>
          </View>
        </Card>
      </View>

      <FlatList
        data={invoices}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <EmptyState
            icon="document-text-outline"
            title={t.common.noData}
            subtitle={t.common.syncFirstHint}
            palette={palette}
          />
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => onSelectInvoice(item.id)}>
            <Card palette={palette} style={styles.rowCard}>
              <View style={styles.rowTop}>
                <View style={styles.rowLeft}>
                  <Text style={[styles.invNum, { color: palette.text }]}>
                    #{item.invoiceNumber}
                  </Text>
                  <StatusBadge
                    label={item.remainingAmount === 0 ? t.common.paid : t.common.due}
                    tone={item.remainingAmount === 0 ? 'jama' : 'baki'}
                    palette={palette}
                  />
                  <StatusBadge
                    label={item.partyType === 'BUYER' ? t.common.buyer : t.common.customer}
                    tone="neutral"
                    palette={palette}
                  />
                  {item.outboxStatus === 'CONFLICT' || item.outboxStatus === 'REJECTED' ? (
                    <StatusBadge label={t.common.notOnLaptop} tone="baki" palette={palette} />
                  ) : item.outboxStatus ? (
                    <StatusBadge label={t.common.pendingSync} tone="expense" palette={palette} />
                  ) : null}
                </View>
                <Text style={[styles.invTotal, { color: palette.text }]}>
                  {formatCurrency(item.totalAmount)}
                </Text>
              </View>

              <View style={styles.rowBottom}>
                <Text style={[styles.partyText, { color: palette.textSecondary }]}>
                  {item.partyName} · {formatDisplayDate(item.invoiceDate)}
                </Text>
                {item.remainingAmount > 0 ? (
                  <Text style={[styles.bakiText, { color: palette.baki }]}>
                    {t.common.due}: {formatCurrency(item.remainingAmount)}
                  </Text>
                ) : null}
              </View>
            </Card>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  controls: { paddingHorizontal: 14, paddingTop: 12, gap: 10 },
  heading: { fontSize: 20, fontWeight: '700' },
  summaryStrip: { flexDirection: 'row', justifyContent: 'space-between', padding: 10 },
  summaryItem: { flex: 1, alignItems: 'center' },
  summaryLbl: { fontSize: 11, fontWeight: '600' },
  summaryVal: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'], marginTop: 2 },
  listContent: { padding: 14, gap: 10, paddingBottom: 28 },
  rowCard: { gap: 6 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, flexWrap: 'wrap' },
  invNum: { fontSize: 15, fontWeight: '700' },
  invTotal: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  rowBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  partyText: { fontSize: 12, flexShrink: 1 },
  bakiText: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
