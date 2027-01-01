import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Card, EmptyState, FilterChip, StatusBadge } from '../components/UiPrimitives';
import { formatCurrency } from '../domain/currency';
import { formatDisplayDate, formatLocalDate } from '../domain/dateUtils';
import type { MobileTranslation } from '../localization/translations';
import type { ShayonaPalette } from '../theme/tokens';
import type { InvoiceDetailData, RecordOfflinePaymentInput } from '../types/sync';

interface InvoiceDetailScreenProps {
  detail: InvoiceDetailData;
  onBack: () => void;
  onRecordPayment: (input: RecordOfflinePaymentInput) => Promise<void>;
  palette: ShayonaPalette;
  t: MobileTranslation;
}

export function InvoiceDetailScreen({
  detail,
  onBack,
  onRecordPayment,
  palette,
  t,
}: InvoiceDetailScreenProps) {
  const { invoice, items, payments } = detail;
  const [payFormOpen, setPayFormOpen] = useState(false);
  const [amountText, setAmountText] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => formatLocalDate(new Date()));
  const [payNotes, setPayNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSavePayment = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const parsed = Number.parseFloat(amountText);
    const amountPaise = Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) : 0;

    setSaving(true);
    try {
      await onRecordPayment({
        invoiceId: invoice.id,
        amount: amountPaise,
        paymentDate,
        notes: payNotes,
      });
      setPayFormOpen(false);
      setAmountText('');
      setPayNotes('');
      setSuccessMsg(t.invoices.paymentSaved);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to record payment.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.topActionRow}>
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

        {invoice.remainingAmount > 0 ? (
          <Pressable
            onPress={() => {
              setPayFormOpen((v) => !v);
              setErrorMsg(null);
              if (!amountText) {
                setAmountText((invoice.remainingAmount / 100).toFixed(2));
              }
            }}
            style={[styles.payTriggerBtn, { backgroundColor: palette.primary }]}
          >
            <Ionicons name="cash-outline" size={16} color="#ffffff" />
            <Text style={styles.payTriggerText}>{t.invoices.recordPaymentBtn}</Text>
          </Pressable>
        ) : null}
      </View>

      {successMsg ? (
        <Card
          palette={palette}
          style={{ backgroundColor: palette.jamaBg, borderColor: palette.jamaBorder }}
        >
          <Text style={{ color: palette.jama, fontSize: 13, fontWeight: '600' }}>
            {successMsg}
          </Text>
        </Card>
      ) : null}

      {payFormOpen && invoice.remainingAmount > 0 ? (
        <Card palette={palette} style={styles.payFormCard}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            {t.invoices.recordPaymentBtn}
          </Text>
          {errorMsg ? (
            <Text style={{ color: palette.baki, fontSize: 12, fontWeight: '600' }}>
              {errorMsg}
            </Text>
          ) : null}
          <Text style={[styles.formLbl, { color: palette.textSecondary }]}>
            {t.invoices.payAmountLabel}
          </Text>
          <TextInput
            value={amountText}
            onChangeText={setAmountText}
            keyboardType="decimal-pad"
            placeholder="0.00"
            placeholderTextColor={palette.textMuted}
            style={[
              styles.input,
              { backgroundColor: palette.input, borderColor: palette.border, color: palette.text },
            ]}
          />
          <FilterChip
            label={`${t.invoices.payFullBakiBtn} (${formatCurrency(invoice.remainingAmount)})`}
            active={false}
            onPress={() => setAmountText((invoice.remainingAmount / 100).toFixed(2))}
            palette={palette}
          />
          <Text style={[styles.formLbl, { color: palette.textSecondary }]}>
            {t.invoices.payDateLabel}
          </Text>
          <TextInput
            value={paymentDate}
            onChangeText={setPaymentDate}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={palette.textMuted}
            style={[
              styles.input,
              { backgroundColor: palette.input, borderColor: palette.border, color: palette.text },
            ]}
          />
          <TextInput
            value={payNotes}
            onChangeText={setPayNotes}
            placeholder={t.invoices.payNotesLabel}
            placeholderTextColor={palette.textMuted}
            style={[
              styles.input,
              { backgroundColor: palette.input, borderColor: palette.border, color: palette.text },
            ]}
          />
          <Pressable
            onPress={() => void handleSavePayment()}
            disabled={saving}
            style={[
              styles.savePayBtn,
              { backgroundColor: palette.primary, opacity: saving ? 0.7 : 1 },
            ]}
          >
            <Text style={styles.payTriggerText}>{t.invoices.savePaymentBtn}</Text>
          </Pressable>
        </Card>
      ) : null}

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
              {invoice.outboxStatus === 'CONFLICT' || invoice.outboxStatus === 'REJECTED' ? (
                <StatusBadge label={t.common.notOnLaptop} tone="baki" palette={palette} />
              ) : invoice.outboxStatus ? (
                <StatusBadge label={t.common.pendingSync} tone="expense" palette={palette} />
              ) : null}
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
              <View style={styles.invBadgeRow}>
                <Text style={[styles.payDate, { color: palette.text }]}>
                  {formatDisplayDate(pay.paymentDate)}
                </Text>
                {pay.outboxStatus === 'CONFLICT' || pay.outboxStatus === 'REJECTED' ? (
                  <StatusBadge label={t.common.notOnLaptop} tone="baki" palette={palette} />
                ) : pay.outboxStatus ? (
                  <StatusBadge label={t.common.pendingSync} tone="expense" palette={palette} />
                ) : null}
              </View>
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
  topActionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
  },
  backText: { fontSize: 13, fontWeight: '600' },
  payTriggerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
  },
  payTriggerText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
  payFormCard: { gap: 8 },
  formLbl: { fontSize: 12, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
  },
  savePayBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    paddingVertical: 11,
    marginTop: 4,
  },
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
