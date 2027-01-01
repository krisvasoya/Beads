import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Card, EmptyState, FilterChip, StatusBadge } from '../components/UiPrimitives';
import { formatCurrency } from '../domain/currency';
import { formatDisplayDate, type DateFilterPreset } from '../domain/dateUtils';
import type { MobileTranslation } from '../localization/translations';
import type { ShayonaPalette } from '../theme/tokens';
import type { DashboardSummaryData } from '../types/sync';

interface DashboardScreenProps {
  summary: DashboardSummaryData | null;
  preset: DateFilterPreset;
  onPresetChange: (preset: DateFilterPreset) => void;
  lastSyncAt: string | null;
  isPaired: boolean;
  onOpenInvoice: (invoiceId: string) => void;
  onOpenSync: () => void;
  palette: ShayonaPalette;
  t: MobileTranslation;
}

const PRESETS: DateFilterPreset[] = ['ALL', 'TODAY', 'THIS_WEEK', 'THIS_MONTH', 'THIS_YEAR'];

export function DashboardScreen({
  summary,
  preset,
  onPresetChange,
  lastSyncAt,
  isPaired,
  onOpenInvoice,
  onOpenSync,
  palette,
  t,
}: DashboardScreenProps) {
  const presetLabel = (p: DateFilterPreset) => {
    switch (p) {
      case 'ALL':
        return t.common.all;
      case 'TODAY':
        return t.common.today;
      case 'THIS_WEEK':
        return t.common.thisWeek;
      case 'THIS_MONTH':
        return t.common.thisMonth;
      case 'THIS_YEAR':
        return t.common.thisYear;
    }
  };

  const hasData =
    summary !== null &&
    (summary.totalInvoicesCount > 0 ||
      summary.customersCount > 0 ||
      summary.buyersCount > 0 ||
      summary.totalExpensesPaise > 0);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.titleRow}>
        <Text style={[styles.heading, { color: palette.text }]}>{t.dashboard.title}</Text>
        <Pressable
          onPress={onOpenSync}
          style={[
            styles.syncPill,
            {
              backgroundColor: isPaired ? palette.accentSoft : palette.warningBg,
              borderColor: isPaired ? palette.primary : palette.warning,
            },
          ]}
        >
          <Ionicons
            name={isPaired ? 'wifi-outline' : 'qr-code-outline'}
            size={14}
            color={isPaired ? palette.accentText : palette.warning}
          />
          <Text
            style={[
              styles.syncPillText,
              { color: isPaired ? palette.accentText : palette.warning },
            ]}
            numberOfLines={1}
          >
            {lastSyncAt ? `${t.dashboard.lastSync}: ${lastSyncAt.slice(0, 16).replace('T', ' ')}` : t.dashboard.neverSynced}
          </Text>
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipRow}>
        {PRESETS.map((p) => (
          <FilterChip
            key={p}
            label={presetLabel(p)}
            active={preset === p}
            onPress={() => onPresetChange(p)}
            palette={palette}
          />
        ))}
      </ScrollView>

      {!hasData ? (
        <EmptyState
          icon="cloud-offline-outline"
          title={t.common.noData}
          subtitle={t.common.syncFirstHint}
          palette={palette}
        />
      ) : (
        <>
          <View style={styles.kpiGrid}>
            <Card palette={palette} style={styles.kpiCard}>
              <Text style={[styles.kpiLabel, { color: palette.textSecondary }]}>
                {t.dashboard.totalBilled}
              </Text>
              <Text style={[styles.kpiValue, { color: palette.text }]}>
                {formatCurrency(summary.totalBilledPaise)}
              </Text>
            </Card>

            <Card
              palette={palette}
              style={{
                ...styles.kpiCard,
                backgroundColor: palette.jamaBg,
                borderColor: palette.jamaBorder,
              }}
            >
              <Text style={[styles.kpiLabel, { color: palette.jama }]}>
                {t.dashboard.totalJama}
              </Text>
              <Text style={[styles.kpiValue, { color: palette.jama }]}>
                {formatCurrency(summary.totalJamaPaise)}
              </Text>
            </Card>

            <Card
              palette={palette}
              style={{
                ...styles.kpiCard,
                backgroundColor: palette.bakiBg,
                borderColor: palette.bakiBorder,
              }}
            >
              <Text style={[styles.kpiLabel, { color: palette.baki }]}>
                {t.dashboard.pendingBaki}
              </Text>
              <Text style={[styles.kpiValue, { color: palette.baki }]}>
                {formatCurrency(summary.totalBakiPaise)}
              </Text>
            </Card>

            <Card
              palette={palette}
              style={{
                ...styles.kpiCard,
                backgroundColor: palette.expenseBg,
                borderColor: palette.expenseBorder,
              }}
            >
              <Text style={[styles.kpiLabel, { color: palette.expense }]}>
                {t.dashboard.totalExpenses}
              </Text>
              <Text style={[styles.kpiValue, { color: palette.expense }]}>
                {formatCurrency(summary.totalExpensesPaise)}
              </Text>
            </Card>
          </View>

          <Card palette={palette} style={styles.countsCard}>
            <View style={styles.countItem}>
              <Text style={[styles.countNum, { color: palette.text }]}>
                {summary.totalInvoicesCount}
              </Text>
              <Text style={[styles.countLbl, { color: palette.textSecondary }]}>
                {t.dashboard.invoicesCount}
              </Text>
            </View>
            <View style={[styles.divider, { backgroundColor: palette.border }]} />
            <View style={styles.countItem}>
              <Text style={[styles.countNum, { color: palette.jama }]}>
                {summary.paidBillsCount}
              </Text>
              <Text style={[styles.countLbl, { color: palette.textSecondary }]}>
                {t.dashboard.paidBills}
              </Text>
            </View>
            <View style={[styles.divider, { backgroundColor: palette.border }]} />
            <View style={styles.countItem}>
              <Text style={[styles.countNum, { color: palette.baki }]}>
                {summary.pendingBillsCount}
              </Text>
              <Text style={[styles.countLbl, { color: palette.textSecondary }]}>
                {t.dashboard.pendingBills}
              </Text>
            </View>
            <View style={[styles.divider, { backgroundColor: palette.border }]} />
            <View style={styles.countItem}>
              <Text style={[styles.countNum, { color: palette.text }]}>
                {summary.customersCount + summary.buyersCount}
              </Text>
              <Text style={[styles.countLbl, { color: palette.textSecondary }]}>
                {t.dashboard.customersAndBuyers}
              </Text>
            </View>
          </Card>

          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            {t.dashboard.recentInvoices}
          </Text>
          {summary.recentInvoices.length === 0 ? (
            <EmptyState icon="receipt-outline" title={t.common.noData} palette={palette} />
          ) : (
            summary.recentInvoices.map((inv) => (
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
                      {inv.outboxStatus === 'CONFLICT' || inv.outboxStatus === 'REJECTED' ? (
                        <StatusBadge
                          label={t.common.notOnLaptop}
                          tone="baki"
                          palette={palette}
                        />
                      ) : inv.outboxStatus ? (
                        <StatusBadge
                          label={t.common.pendingSync}
                          tone="expense"
                          palette={palette}
                        />
                      ) : null}
                    </View>
                    <Text style={[styles.amountText, { color: palette.text }]}>
                      {formatCurrency(inv.totalAmount)}
                    </Text>
                  </View>
                  <View style={styles.rowBottom}>
                    <Text style={[styles.rowSecondary, { color: palette.textSecondary }]}>
                      {inv.partyName} · {formatDisplayDate(inv.invoiceDate)}
                    </Text>
                    {inv.remainingAmount > 0 ? (
                      <Text style={[styles.bakiInline, { color: palette.baki }]}>
                        {t.common.due}: {formatCurrency(inv.remainingAmount)}
                      </Text>
                    ) : null}
                  </View>
                </Card>
              </Pressable>
            ))
          )}

          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            {t.dashboard.recentPayments}
          </Text>
          {summary.recentPayments.length === 0 ? (
            <EmptyState icon="cash-outline" title={t.invoices.noPayments} palette={palette} />
          ) : (
            summary.recentPayments.map((pay) => (
              <Pressable key={pay.id} onPress={() => onOpenInvoice(pay.invoiceId)}>
                <Card palette={palette} style={styles.rowCard}>
                  <View style={styles.rowTop}>
                    <View style={styles.rowLeft}>
                      <Text style={[styles.rowPrimary, { color: palette.text }]}>
                        #{pay.invoiceNumber} · {pay.partyName}
                      </Text>
                      {pay.outboxStatus === 'CONFLICT' || pay.outboxStatus === 'REJECTED' ? (
                        <StatusBadge
                          label={t.common.notOnLaptop}
                          tone="baki"
                          palette={palette}
                        />
                      ) : null}
                    </View>
                    <Text style={[styles.amountText, { color: palette.jama }]}>
                      +{formatCurrency(pay.amount)}
                    </Text>
                  </View>
                  <Text style={[styles.rowSecondary, { color: palette.textSecondary }]}>
                    {formatDisplayDate(pay.paymentDate)}
                    {pay.notes ? ` · ${pay.notes}` : ''}
                  </Text>
                </Card>
              </Pressable>
            ))
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 14, gap: 10, paddingBottom: 28 },
  titleRow: { gap: 6 },
  heading: { fontSize: 20, fontWeight: '700' },
  syncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    gap: 6,
  },
  syncPillText: { fontSize: 11, fontWeight: '600' },
  chipRow: { marginVertical: 4 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiCard: { width: '48.3%', padding: 12 },
  kpiLabel: { fontSize: 12, fontWeight: '600', marginBottom: 4 },
  kpiValue: { fontSize: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  countsCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  countItem: { flex: 1, alignItems: 'center', gap: 2 },
  countNum: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  countLbl: { fontSize: 11, fontWeight: '500', textAlign: 'center' },
  divider: { width: 1, height: 28 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginTop: 6 },
  rowCard: { gap: 6 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  rowPrimary: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  amountText: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  rowBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowSecondary: { fontSize: 12 },
  bakiInline: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
