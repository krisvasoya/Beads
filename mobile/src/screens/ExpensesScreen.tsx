import React from 'react';
import { FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Card, EmptyState, FilterChip } from '../components/UiPrimitives';
import { formatCurrency } from '../domain/currency';
import { formatDisplayDate, type DateFilterPreset } from '../domain/dateUtils';
import type { MobileTranslation } from '../localization/translations';
import type { ShayonaPalette } from '../theme/tokens';
import type { SnapshotExpenseRow } from '../types/sync';

interface ExpensesScreenProps {
  expenses: SnapshotExpenseRow[];
  preset: DateFilterPreset;
  onPresetChange: (preset: DateFilterPreset) => void;
  palette: ShayonaPalette;
  t: MobileTranslation;
}

const PRESETS: DateFilterPreset[] = ['ALL', 'TODAY', 'THIS_WEEK', 'THIS_MONTH', 'THIS_YEAR'];

export function ExpensesScreen({
  expenses,
  preset,
  onPresetChange,
  palette,
  t,
}: ExpensesScreenProps) {
  const totalPaise = expenses.reduce((sum, e) => sum + e.amount, 0);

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

  return (
    <View style={styles.container}>
      <View style={styles.controls}>
        <Text style={[styles.heading, { color: palette.text }]}>{t.expenses.title}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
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

        <Card
          palette={palette}
          style={{
            ...styles.summaryCard,
            backgroundColor: palette.expenseBg,
            borderColor: palette.expenseBorder,
          }}
        >
          <Text style={[styles.summaryLbl, { color: palette.expense }]}>
            {t.expenses.totalLabel} ({expenses.length})
          </Text>
          <Text style={[styles.summaryVal, { color: palette.expense }]}>
            {formatCurrency(totalPaise)}
          </Text>
        </Card>
      </View>

      <FlatList
        data={expenses}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <EmptyState icon="wallet-outline" title={t.expenses.empty} palette={palette} />
        }
        renderItem={({ item }) => (
          <Card palette={palette} style={styles.rowCard}>
            <View style={styles.row}>
              <Text style={[styles.dateText, { color: palette.text }]}>
                {formatDisplayDate(item.expenseDate)}
              </Text>
              <Text style={[styles.amtText, { color: palette.expense }]}>
                {formatCurrency(item.amount)}
              </Text>
            </View>
          </Card>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  controls: { paddingHorizontal: 14, paddingTop: 12, gap: 10 },
  heading: { fontSize: 20, fontWeight: '700' },
  summaryCard: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLbl: { fontSize: 13, fontWeight: '600' },
  summaryVal: { fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  listContent: { padding: 14, gap: 10, paddingBottom: 28 },
  rowCard: {},
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dateText: { fontSize: 14, fontWeight: '600' },
  amtText: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
