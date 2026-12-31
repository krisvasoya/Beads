import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Card, EmptyState, StatusBadge } from '../components/UiPrimitives';
import { formatCurrency } from '../domain/currency';
import { formatDisplayDate } from '../domain/dateUtils';
import type { MobileTranslation } from '../localization/translations';
import type { ShayonaPalette } from '../theme/tokens';
import type { PartyDetailData } from '../types/sync';

interface PartyDetailScreenProps {
  detail: PartyDetailData;
  onBack: () => void;
  onOpenInvoice: (invoiceId: string) => void;
  palette: ShayonaPalette;
  t: MobileTranslation;
}

export function PartyDetailScreen({
  detail,
  onBack,
  onOpenInvoice,
  palette,
  t,
}: PartyDetailScreenProps) {
  const { party, invoices, payments } = detail;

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
        <View style={styles.headerTop}>
          <View style={styles.headerInfo}>
            <Text style={[styles.partyName, { color: palette.text }]}>{party.name}</Text>
            {party.phone ? (
              <Text style={[styles.partyMeta, { color: palette.textSecondary }]}>
                {party.phone}
              </Text>
            ) : null}
            {party.address ? (
              <Text style={[styles.partyMeta, { color: palette.textSecondary }]}>
                {party.address}
              </Text>
            ) : null}
          </View>
          <StatusBadge
            label={party.partyType === 'BUYER' ? t.common.buyer : t.common.customer}
            tone="neutral"
            palette={palette}
          />
        </View>

        <View style={styles.totalsRow}>
          <View
            style={[
              styles.totalBox,
              { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.boxLbl, { color: palette.textSecondary }]}>
              {t.parties.totalBilled}
            </Text>
            <Text style={[styles.boxVal, { color: palette.text }]}>
              {formatCurrency(party.totalAmount)}
            </Text>
          </View>
          <View
            style={[
              styles.totalBox,
              { backgroundColor: palette.jamaBg, borderColor: palette.jamaBorder },
            ]}
          >
            <Text style={[styles.boxLbl, { color: palette.jama }]}>
              {t.parties.totalJama}
            </Text>
            <Text style={[styles.boxVal, { color: palette.jama }]}>
              {formatCurrency(party.totalJama)}
            </Text>
          </View>
          <View
            style={[
              styles.totalBox,
              { backgroundColor: palette.bakiBg, borderColor: palette.bakiBorder },
            ]}
          >
            <Text style={[styles.boxLbl, { color: palette.baki }]}>
              {t.parties.totalBaki}
            </Text>
            <Text style={[styles.boxVal, { color: palette.baki }]}>
              {formatCurrency(party.totalBaki)}
            </Text>
          </View>
        </View>
      </Card>

      <Text style={[styles.sectionTitle, { color: palette.text }]}>
        {t.parties.billsList} ({invoices.length})
      </Text>
      {invoices.length === 0 ? (
        <EmptyState icon="receipt-outline" title={t.parties.noBills} palette={palette} />
      ) : (
        invoices.map((inv) => (
          <Pressable key={inv.id} onPress={() => onOpenInvoice(inv.id)}>
            <Card palette={palette} style={styles.rowCard}>
              <View style={styles.rowTop}>
                <View style={styles.rowLeft}>
                  <Text style={[styles.rowPrimary, { color: palette.text }]}>
                    #{inv.invoiceNumber}
                  </Text>
                  <StatusBadge
                    label={inv.remainingAmount === 0 ? t.common.paid : t.common.due}
                    tone={inv.remainingAmount === 0 ? 'jama' : 'baki'}
                    palette={palette}
                  />
                </View>
                <Text style={[styles.rowAmt, { color: palette.text }]}>
                  {formatCurrency(inv.totalAmount)}
                </Text>
              </View>
              <View style={styles.rowBottom}>
                <Text style={[styles.rowMeta, { color: palette.textSecondary }]}>
                  {formatDisplayDate(inv.invoiceDate)}
                </Text>
                {inv.remainingAmount > 0 ? (
                  <Text style={[styles.rowBaki, { color: palette.baki }]}>
                    {t.common.due}: {formatCurrency(inv.remainingAmount)}
                  </Text>
                ) : null}
              </View>
            </Card>
          </Pressable>
        ))
      )}

      <Text style={[styles.sectionTitle, { color: palette.text }]}>
        {t.parties.paymentsList} ({payments.length})
      </Text>
      {payments.length === 0 ? (
        <EmptyState icon="cash-outline" title={t.parties.noPayments} palette={palette} />
      ) : (
        payments.map((pay) => (
          <Pressable key={pay.id} onPress={() => onOpenInvoice(pay.invoiceId)}>
            <Card palette={palette} style={styles.rowCard}>
              <View style={styles.rowTop}>
                <Text style={[styles.rowPrimary, { color: palette.text }]}>
                  #{pay.invoiceNumber}
                </Text>
                <Text style={[styles.rowAmt, { color: palette.jama }]}>
                  +{formatCurrency(pay.amount)}
                </Text>
              </View>
              <Text style={[styles.rowMeta, { color: palette.textSecondary }]}>
                {formatDisplayDate(pay.paymentDate)}
                {pay.notes ? ` · ${pay.notes}` : ''}
              </Text>
            </Card>
          </Pressable>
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
  headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  headerInfo: { flex: 1, gap: 2 },
  partyName: { fontSize: 20, fontWeight: '700' },
  partyMeta: { fontSize: 13 },
  totalsRow: { flexDirection: 'row', gap: 8 },
  totalBox: { flex: 1, borderWidth: 1, borderRadius: 10, padding: 10, gap: 2 },
  boxLbl: { fontSize: 11, fontWeight: '600' },
  boxVal: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  rowCard: { gap: 6 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowPrimary: { fontSize: 14, fontWeight: '700' },
  rowAmt: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  rowBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowMeta: { fontSize: 12 },
  rowBaki: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
