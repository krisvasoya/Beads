import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Card, EmptyState, StatusBadge } from '../components/UiPrimitives';
import { formatCurrency } from '../domain/currency';
import { formatDisplayDate } from '../domain/dateUtils';
import type { MobileTranslation } from '../localization/translations';
import type { ShayonaPalette } from '../theme/tokens';
import type { InvoiceDetailData } from '../types/sync';

interface InvoiceDetailScreenProps {
  detail: InvoiceDetailData;
  onBack: () => void;
  palette: ShayonaPalette;
  t: MobileTranslation;
}

export function InvoiceDetailScreen({
  detail,
  onBack,
  palette,
  t,
}: InvoiceDetailScreenProps) {
  const { invoice, items, payments } = detail;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Pressable
        onPress={onBack}
        style={[
          styles.backBtn,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <Ionicons name="arrow-back" size={16} color={palette.text} />
        <Text style={[styles.backText, { color: palette.text }]}>{t.common.back}</Text>
      </Pressable>

      <Card palette={palette} style={styles.headerCard}>
        <View style={styles.topRow}>
          <View style={styles.titleBlock}>
            <View style={styles.invBadgeRow}>
              <Text style={[styles.invTitle, { color: palette.text }]}>
                #{invoice.invoiceNumber}
              </Text>
              <StatusBadge
                label={invoice.remainingAmount === 0 ? t.common.paid : t.common.due}
                tone={invoice.remainingAmount === 0 ? 'jama' : 'baki'}
                palette={palette}
              />
            </View>
            <Text style={[styles.partyName, { color: palette.primary }]}>
              {invoice.partyName}
              {invoice.partyPhone ? ` (${invoice.partyPhone})` : ''}
            </Text>
          </View>
          <Text style={[styles.dateText, { color: palette.textSecondary }]}>
            {formatDisplayDate(invoice.invoiceDate)}
          </Text>
        </View>

        <View style={styles.totalsRow}>
          <View
            style={[
              styles.totalBox,
              { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.boxLbl, { color: palette.textSecondary }]}>
              {t.common.billed}
            </Text>
            <Text style={[styles.boxVal, { color: palette.text }]}>
              {formatCurrency(invoice.totalAmount)}
            </Text>
          </View>
          <View
            style={[
              styles.totalBox,
              { backgroundColor: palette.jamaBg, borderColor: palette.jamaBorder },
            ]}
          >
            <Text style={[styles.boxLbl, { color: palette.jama }]}>{t.common.jama}</Text>
            <Text style={[styles.boxVal, { color: palette.jama }]}>
              {formatCurrency(invoice.paidAmount)}
            </Text>
          </View>
          <View
            style={[
              styles.totalBox,
              { backgroundColor: palette.bakiBg, borderColor: palette.bakiBorder },
            ]}
          >
            <Text style={[styles.boxLbl, { color: palette.baki }]}>{t.common.baki}</Text>
            <Text style={[styles.boxVal, { color: palette.baki }]}>
              {formatCurrency(invoice.remainingAmount)}
            </Text>
          </View>
        </View>

        {invoice.notes ? (
          <Text style={[styles.notesText, { color: palette.textSecondary }]}>
            {t.invoices.notes}: {invoice.notes}
          </Text>
        ) : null}
      </Card>

      <Text style={[styles.sectionTitle, { color: palette.text }]}>
        {t.invoices.itemsTitle} ({items.length})
      </Text>
      <Card palette={palette} style={styles.itemsCard}>
        {items.map((item, idx) => (
          <View
            key={item.id}
            style={[
              styles.itemRow,
              idx < items.length - 1
                ? { borderBottomWidth: 1, borderBottomColor: palette.border }
                : undefined,
            ]}
          >
            <View style={styles.itemLeft}>
              <Text style={[styles.itemName, { color: palette.text }]}>
                {idx + 1}. {item.itemName}
              </Text>
              <Text style={[styles.itemMeta, { color: palette.textSecondary }]}>
                {t.invoices.qty}: {item.quantity} × {formatCurrency(item.rate)}
              </Text>
            </View>
            <Text style={[styles.itemAmt, { color: palette.text }]}>
              {formatCurrency(item.amount)}
            </Text>
          </View>
        ))}
      </Card>

      <Text style={[styles.sectionTitle, { color: palette.text }]}>
        {t.invoices.paymentHistory} ({payments.length})
      </Text>
      {payments.length === 0 ? (
        <EmptyState icon="cash-outline" title={t.invoices.noPayments} palette={palette} />
      ) : (
        payments.map((pay) => (
          <Card key={pay.id} palette={palette} style={styles.payCard}>
            <View style={styles.payRow}>
              <Text style={[styles.payDate, { color: palette.text }]}>
                {formatDisplayDate(pay.paymentDate)}
              </Text>
              <Text style={[styles.payAmt, { color: palette.jama }]}>
                +{formatCurrency(pay.amount)}
              </Text>
            </View>
            {pay.notes ? (
              <Text style={[styles.payNotes, { color: palette.textSecondary }]}>
                {pay.notes}
              </Text>
            ) : null}
          </Card>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 14, gap: 12, paddingBottom: 28 },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
  },
  backText: { fontSize: 13, fontWeight: '600' },
  headerCard: { gap: 12 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  titleBlock: { flex: 1, gap: 4 },
  invBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  invTitle: { fontSize: 20, fontWeight: '700' },
  partyName: { fontSize: 14, fontWeight: '600' },
  dateText: { fontSize: 13, fontWeight: '600' },
  totalsRow: { flexDirection: 'row', gap: 8 },
  totalBox: { flex: 1, borderWidth: 1, borderRadius: 10, padding: 10, gap: 2 },
  boxLbl: { fontSize: 11, fontWeight: '600' },
  boxVal: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  notesText: { fontSize: 12 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  itemsCard: { paddingVertical: 6 },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 8,
  },
  itemLeft: { flex: 1, gap: 2 },
  itemName: { fontSize: 14, fontWeight: '600' },
  itemMeta: { fontSize: 12, fontVariant: ['tabular-nums'] },
  itemAmt: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  payCard: { gap: 4 },
  payRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  payDate: { fontSize: 13, fontWeight: '600' },
  payAmt: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  payNotes: { fontSize: 12 },
});
