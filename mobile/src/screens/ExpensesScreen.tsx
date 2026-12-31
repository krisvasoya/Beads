import React, { useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Card, EmptyState, FilterChip } from '../components/UiPrimitives';
import { formatCurrency } from '../domain/currency';
import { formatDisplayDate, formatLocalDate, type DateFilterPreset } from '../domain/dateUtils';
import type { MobileTranslation } from '../localization/translations';
import type { ShayonaPalette } from '../theme/tokens';
import type { ExpenseFormInput, SnapshotExpenseRow } from '../types/sync';

interface ExpensesScreenProps {
  expenses: SnapshotExpenseRow[];
  preset: DateFilterPreset;
  onPresetChange: (preset: DateFilterPreset) => void;
  onCreateExpense: (input: ExpenseFormInput) => Promise<void>;
  onUpdateExpense: (expenseId: string, input: ExpenseFormInput) => Promise<void>;
  onDeleteExpense: (expenseId: string) => Promise<void>;
  palette: ShayonaPalette;
  t: MobileTranslation;
}

const PRESETS: DateFilterPreset[] = ['ALL', 'TODAY', 'THIS_WEEK', 'THIS_MONTH', 'THIS_YEAR'];

export function ExpensesScreen({
  expenses,
  preset,
  onPresetChange,
  onCreateExpense,
  onUpdateExpense,
  onDeleteExpense,
  palette,
  t,
}: ExpensesScreenProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expenseDate, setExpenseDate] = useState(() => formatLocalDate(new Date()));
  const [amountRupees, setAmountRupees] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  const openAdd = () => {
    setEditingId(null);
    setExpenseDate(formatLocalDate(new Date()));
    setAmountRupees('');
    setErrorMsg(null);
    setFormOpen((v) => !v);
  };

  const openEdit = (item: SnapshotExpenseRow) => {
    setEditingId(item.id);
    setExpenseDate(item.expenseDate);
    setAmountRupees((item.amount / 100).toFixed(2));
    setErrorMsg(null);
    setFormOpen(true);
  };

  const handleSave = async () => {
    setErrorMsg(null);
    const parsed = Number.parseFloat(amountRupees);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setErrorMsg('Expense amount must be greater than zero.');
      return;
    }
    const input: ExpenseFormInput = {
      expenseDate,
      amount: Math.round(parsed * 100),
    };
    setSaving(true);
    try {
      if (editingId) {
        await onUpdateExpense(editingId, input);
      } else {
        await onCreateExpense(input);
      }
      setFormOpen(false);
      setEditingId(null);
      setAmountRupees('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (item: SnapshotExpenseRow) => {
    Alert.alert(
      t.expenses.deleteConfirmTitle,
      `${t.expenses.deleteConfirmMsg}\n(${formatDisplayDate(item.expenseDate)} · ${formatCurrency(item.amount)})`,
      [
        { text: t.common.cancel, style: 'cancel' },
        {
          text: t.common.delete,
          style: 'destructive',
          onPress: () => {
            void (async () => {
              try {
                await onDeleteExpense(item.id);
              } catch (err) {
                setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
              }
            })();
          },
        },
      ],
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.controls}>
        <View style={styles.titleRow}>
          <Text style={[styles.heading, { color: palette.text }]}>{t.expenses.title}</Text>
          <Pressable
            onPress={openAdd}
            style={[styles.addBtn, { backgroundColor: palette.primary }]}
          >
            <Ionicons name={formOpen ? 'close' : 'add'} size={16} color="#ffffff" />
            <Text style={styles.addBtnText}>
              {formOpen ? t.common.cancel : t.expenses.addExpense}
            </Text>
          </Pressable>
        </View>

        {formOpen ? (
          <Card palette={palette} style={styles.formCard}>
            <Text style={[styles.formTitle, { color: palette.text }]}>
              {editingId ? t.expenses.editExpense : t.expenses.addExpense}
            </Text>
            {errorMsg ? (
              <Text style={{ color: palette.baki, fontSize: 12, fontWeight: '600' }}>
                {errorMsg}
              </Text>
            ) : null}
            <TextInput
              value={expenseDate}
              onChangeText={setExpenseDate}
              placeholder={t.expenses.dateLabel}
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                { backgroundColor: palette.input, borderColor: palette.border, color: palette.text },
              ]}
            />
            <TextInput
              value={amountRupees}
              onChangeText={setAmountRupees}
              placeholder={t.expenses.amountLabel}
              placeholderTextColor={palette.textMuted}
              keyboardType="decimal-pad"
              style={[
                styles.input,
                { backgroundColor: palette.input, borderColor: palette.border, color: palette.text },
              ]}
            />
            <Pressable
              onPress={() => void handleSave()}
              disabled={saving}
              style={[styles.saveBtn, { backgroundColor: palette.primary, opacity: saving ? 0.7 : 1 }]}
            >
              <Text style={styles.addBtnText}>{t.common.save}</Text>
            </Pressable>
          </Card>
        ) : null}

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
            <View style={styles.itemActions}>
              <Pressable onPress={() => openEdit(item)} hitSlop={8} style={styles.iconAct}>
                <Ionicons name="create-outline" size={16} color={palette.textSecondary} />
                <Text style={[styles.actText, { color: palette.textSecondary }]}>
                  {t.common.edit}
                </Text>
              </Pressable>
              <Pressable onPress={() => confirmDelete(item)} hitSlop={8} style={styles.iconAct}>
                <Ionicons name="trash-outline" size={16} color={palette.baki} />
                <Text style={[styles.actText, { color: palette.baki }]}>{t.common.delete}</Text>
              </Pressable>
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
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  heading: { fontSize: 20, fontWeight: '700' },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 7,
    gap: 4,
  },
  addBtnText: { color: '#ffffff', fontSize: 12, fontWeight: '700' },
  formCard: { gap: 8 },
  formTitle: { fontSize: 14, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
  },
  saveBtn: { alignItems: 'center', borderRadius: 9, paddingVertical: 10 },
  summaryCard: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLbl: { fontSize: 13, fontWeight: '600' },
  summaryVal: { fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  listContent: { padding: 14, gap: 10, paddingBottom: 28 },
  rowCard: { gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dateText: { fontSize: 14, fontWeight: '600' },
  amtText: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  itemActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 14, paddingTop: 2 },
  iconAct: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  actText: { fontSize: 12, fontWeight: '600' },
});
