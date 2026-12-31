import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Card, EmptyState, FilterChip, SearchField } from '../components/UiPrimitives';
import { computeLineAmountPaise, formatCurrency } from '../domain/currency';
import { formatLocalDate } from '../domain/dateUtils';
import type { MobileTranslation } from '../localization/translations';
import type { ShayonaPalette } from '../theme/tokens';
import type {
  CreateOfflineInvoiceInput,
  PartySummaryRow,
  SnapshotProductRow,
} from '../types/sync';

interface DraftLineItem {
  key: string;
  itemName: string;
  qtyText: string;
  rateRupeesText: string;
}

interface NewBillScreenProps {
  prefix: string | null;
  customers: PartySummaryRow[];
  buyers: PartySummaryRow[];
  products: SnapshotProductRow[];
  onSaveBill: (input: CreateOfflineInvoiceInput) => Promise<void>;
  onOpenSync: () => void;
  palette: ShayonaPalette;
  t: MobileTranslation;
}

function rupeesToPaiseSafe(text: string): number {
  const num = Number.parseFloat(text);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function NewBillScreen({
  prefix,
  customers,
  buyers,
  products,
  onSaveBill,
  onOpenSync,
  palette,
  t,
}: NewBillScreenProps) {
  const [partyMode, setPartyMode] = useState<'EXISTING_CUSTOMER' | 'WALK_IN_CUSTOMER' | 'EXISTING_BUYER'>(
    'EXISTING_CUSTOMER',
  );
  const [partySearch, setPartySearch] = useState('');
  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [walkInName, setWalkInName] = useState('');
  const [walkInPhone, setWalkInPhone] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(() => formatLocalDate(new Date()));
  const [productSearch, setProductSearch] = useState('');
  const [showCatalog, setShowCatalog] = useState(false);
  const [items, setItems] = useState<DraftLineItem[]>([
    { key: 'row-1', itemName: '', qtyText: '1', rateRupeesText: '' },
  ]);
  const [jamaRupeesText, setJamaRupeesText] = useState('0');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filteredParties = useMemo(() => {
    const list = partyMode === 'EXISTING_BUYER' ? buyers : customers;
    const q = partySearch.trim().toLowerCase();
    if (!q) return list.slice(0, 8);
    return list
      .filter((p) => p.name.toLowerCase().includes(q) || (p.phone ?? '').includes(q))
      .slice(0, 8);
  }, [partyMode, customers, buyers, partySearch]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 10);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          (p.description ?? '').toLowerCase().includes(q),
      )
      .slice(0, 10);
  }, [products, productSearch]);

  const lineAmounts = useMemo(
    () =>
      items.map((row) => {
        const qty = Number.parseFloat(row.qtyText);
        const ratePaise = rupeesToPaiseSafe(row.rateRupeesText);
        return computeLineAmountPaise(qty, ratePaise);
      }),
    [items],
  );

  const grandTotalPaise = useMemo(
    () => lineAmounts.reduce((sum, amt) => sum + amt, 0),
    [lineAmounts],
  );
  const paidPaise = rupeesToPaiseSafe(jamaRupeesText);
  const remainingBakiPaise = Math.max(0, grandTotalPaise - paidPaise);

  if (!prefix) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <EmptyState
          icon="qr-code-outline"
          title={t.billing.pairRequiredTitle}
          subtitle={t.billing.pairRequiredMsg}
          palette={palette}
        />
        <Pressable
          onPress={onOpenSync}
          style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
        >
          <Ionicons name="sync-outline" size={18} color="#ffffff" />
          <Text style={styles.primaryBtnText}>{t.tabs.sync}</Text>
        </Pressable>
      </ScrollView>
    );
  }

  const updateRow = (key: string, patch: Partial<DraftLineItem>) => {
    setItems((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const addBlankRow = () => {
    setItems((prev) => [
      ...prev,
      { key: `row-${Date.now()}-${prev.length + 1}`, itemName: '', qtyText: '1', rateRupeesText: '' },
    ]);
  };

  const insertCatalogProduct = (prod: SnapshotProductRow) => {
    const rateRupees = (prod.sellingRate / 100).toFixed(2);
    setItems((prev) => {
      const emptyIdx = prev.findIndex((r) => !r.itemName.trim() && !r.rateRupeesText.trim());
      if (emptyIdx >= 0) {
        return prev.map((r, i) =>
          i === emptyIdx ? { ...r, itemName: prod.name, rateRupeesText: rateRupees } : r,
        );
      }
      return [
        ...prev,
        {
          key: `row-${Date.now()}-${prev.length + 1}`,
          itemName: prod.name,
          qtyText: '1',
          rateRupeesText: rateRupees,
        },
      ];
    });
    setShowCatalog(false);
    setProductSearch('');
  };

  const removeRow = (key: string) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));
  };

  const handleSave = async () => {
    setErrorMsg(null);
    setSaving(true);
    try {
      await onSaveBill({
        partyMode,
        partyId: selectedPartyId,
        walkInCustomerName: walkInName,
        walkInCustomerPhone: walkInPhone,
        invoiceDate,
        items: items.map((r) => ({
          itemName: r.itemName.trim(),
          quantity: Number.parseFloat(r.qtyText) || 0,
          rate: rupeesToPaiseSafe(r.rateRupeesText),
        })),
        paidAmount: paidPaise,
        notes,
      });
      setItems([{ key: `row-${Date.now()}`, itemName: '', qtyText: '1', rateRupeesText: '' }]);
      setJamaRupeesText('0');
      setNotes('');
      setWalkInName('');
      setWalkInPhone('');
      setSelectedPartyId('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save bill.');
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
      <Text style={[styles.heading, { color: palette.text }]}>{t.billing.title}</Text>

      {errorMsg ? (
        <Card
          palette={palette}
          style={{ backgroundColor: palette.bakiBg, borderColor: palette.bakiBorder }}
        >
          <Text style={[styles.errText, { color: palette.baki }]}>{errorMsg}</Text>
        </Card>
      ) : null}

      <Card palette={palette} style={styles.card}>
        <Text style={[styles.lbl, { color: palette.textSecondary }]}>
          {t.billing.partyModeLabel}
        </Text>
        <View style={styles.chipRow}>
          <FilterChip
            label={t.billing.existingCustomer}
            active={partyMode === 'EXISTING_CUSTOMER'}
            onPress={() => {
              setPartyMode('EXISTING_CUSTOMER');
              setSelectedPartyId('');
            }}
            palette={palette}
          />
          <FilterChip
            label={t.billing.walkInCustomer}
            active={partyMode === 'WALK_IN_CUSTOMER'}
            onPress={() => {
              setPartyMode('WALK_IN_CUSTOMER');
              setSelectedPartyId('');
            }}
            palette={palette}
          />
          <FilterChip
            label={t.billing.existingBuyer}
            active={partyMode === 'EXISTING_BUYER'}
            onPress={() => {
              setPartyMode('EXISTING_BUYER');
              setSelectedPartyId('');
            }}
            palette={palette}
          />
        </View>

        {partyMode === 'WALK_IN_CUSTOMER' ? (
          <View style={styles.fieldGroup}>
            <TextInput
              value={walkInName}
              onChangeText={setWalkInName}
              placeholder={t.billing.walkInName}
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                { backgroundColor: palette.input, borderColor: palette.border, color: palette.text },
              ]}
            />
            <TextInput
              value={walkInPhone}
              onChangeText={setWalkInPhone}
              placeholder={t.billing.walkInPhone}
              placeholderTextColor={palette.textMuted}
              keyboardType="phone-pad"
              style={[
                styles.input,
                { backgroundColor: palette.input, borderColor: palette.border, color: palette.text },
              ]}
            />
          </View>
        ) : (
          <View style={styles.fieldGroup}>
            <SearchField
              value={partySearch}
              onChangeText={setPartySearch}
              placeholder={t.billing.selectParty}
              palette={palette}
            />
            <View style={styles.chipWrap}>
              {filteredParties.map((p) => (
                <FilterChip
                  key={p.id}
                  label={p.phone ? `${p.name} (${p.phone})` : p.name}
                  active={selectedPartyId === p.id}
                  onPress={() => setSelectedPartyId(p.id)}
                  palette={palette}
                />
              ))}
            </View>
          </View>
        )}

        <Text style={[styles.lbl, { color: palette.textSecondary }]}>
          {t.billing.invoiceDate}
        </Text>
        <TextInput
          value={invoiceDate}
          onChangeText={setInvoiceDate}
          placeholder="YYYY-MM-DD"
          placeholderTextColor={palette.textMuted}
          style={[
            styles.input,
            { backgroundColor: palette.input, borderColor: palette.border, color: palette.text },
          ]}
        />
      </Card>

      <Card palette={palette} style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            {t.billing.itemsTitle}
          </Text>
          <Pressable
            onPress={() => setShowCatalog((v) => !v)}
            style={[
              styles.smallBtn,
              { backgroundColor: palette.accentSoft, borderColor: palette.primary },
            ]}
          >
            <Text style={[styles.smallBtnText, { color: palette.accentText }]}>
              {t.billing.pickFromCatalog}
            </Text>
          </Pressable>
        </View>

        {showCatalog ? (
          <View style={styles.catalogBox}>
            <SearchField
              value={productSearch}
              onChangeText={setProductSearch}
              placeholder={t.products.searchPlaceholder}
              palette={palette}
            />
            <View style={styles.chipWrap}>
              {filteredProducts.map((prod) => (
                <FilterChip
                  key={prod.id}
                  label={`${prod.name} · ${formatCurrency(prod.sellingRate)}`}
                  active={false}
                  onPress={() => insertCatalogProduct(prod)}
                  palette={palette}
                />
              ))}
            </View>
          </View>
        ) : null}

        {items.map((row, idx) => (
          <View
            key={row.key}
            style={[
              styles.itemEditor,
              { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={[styles.rowIdx, { color: palette.textSecondary }]}>#{idx + 1}</Text>
              <Text style={[styles.rowAmt, { color: palette.text }]}>
                {formatCurrency(lineAmounts[idx] ?? 0)}
              </Text>
              {items.length > 1 ? (
                <Pressable onPress={() => removeRow(row.key)} hitSlop={8}>
                  <Ionicons name="trash-outline" size={16} color={palette.baki} />
                </Pressable>
              ) : null}
            </View>

            <TextInput
              value={row.itemName}
              onChangeText={(txt) => updateRow(row.key, { itemName: txt })}
              placeholder={t.billing.itemNamePlaceholder}
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                { backgroundColor: palette.input, borderColor: palette.border, color: palette.text },
              ]}
            />

            <View style={styles.qtyRateRow}>
              <View style={styles.halfField}>
                <Text style={[styles.miniLbl, { color: palette.textSecondary }]}>
                  {t.billing.qtyLabel}
                </Text>
                <TextInput
                  value={row.qtyText}
                  onChangeText={(txt) => updateRow(row.key, { qtyText: txt })}
                  keyboardType="decimal-pad"
                  style={[
                    styles.input,
                    { backgroundColor: palette.input, borderColor: palette.border, color: palette.text },
                  ]}
                />
              </View>
              <View style={styles.halfField}>
                <Text style={[styles.miniLbl, { color: palette.textSecondary }]}>
                  {t.billing.rateRupeesLabel}
                </Text>
                <TextInput
                  value={row.rateRupeesText}
                  onChangeText={(txt) => updateRow(row.key, { rateRupeesText: txt })}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={palette.textMuted}
                  style={[
                    styles.input,
                    { backgroundColor: palette.input, borderColor: palette.border, color: palette.text },
                  ]}
                />
              </View>
            </View>
          </View>
        ))}

        <Pressable
          onPress={addBlankRow}
          style={[
            styles.secondaryBtn,
            { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
          ]}
        >
          <Ionicons name="add-circle-outline" size={17} color={palette.primary} />
          <Text style={[styles.secondaryBtnText, { color: palette.primary }]}>
            {t.billing.addRowBtn}
          </Text>
        </Pressable>
      </Card>

      <Card palette={palette} style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            {t.billing.grandTotal}
          </Text>
          <Text style={[styles.grandTotalVal, { color: palette.text }]}>
            {formatCurrency(grandTotalPaise)}
          </Text>
        </View>

        <Text style={[styles.lbl, { color: palette.textSecondary }]}>
          {t.billing.initialJamaLabel}
        </Text>
        <TextInput
          value={jamaRupeesText}
          onChangeText={setJamaRupeesText}
          keyboardType="decimal-pad"
          style={[
            styles.input,
            { backgroundColor: palette.input, borderColor: palette.border, color: palette.text },
          ]}
        />

        <View style={styles.chipRow}>
          <FilterChip
            label={t.billing.fullPaidBtn}
            active={grandTotalPaise > 0 && paidPaise === grandTotalPaise}
            onPress={() => setJamaRupeesText((grandTotalPaise / 100).toFixed(2))}
            palette={palette}
          />
          <FilterChip
            label={t.billing.zeroPaidBtn}
            active={paidPaise === 0}
            onPress={() => setJamaRupeesText('0')}
            palette={palette}
          />
        </View>

        <View style={styles.rowBetween}>
          <Text style={[styles.lbl, { color: palette.baki }]}>{t.billing.remainingBaki}</Text>
          <Text style={[styles.bakiVal, { color: palette.baki }]}>
            {formatCurrency(remainingBakiPaise)}
          </Text>
        </View>

        <TextInput
          value={notes}
          onChangeText={setNotes}
          placeholder={t.billing.notesLabel}
          placeholderTextColor={palette.textMuted}
          style={[
            styles.input,
            { backgroundColor: palette.input, borderColor: palette.border, color: palette.text },
          ]}
        />

        <Pressable
          onPress={() => void handleSave()}
          disabled={saving}
          style={[
            styles.primaryBtn,
            { backgroundColor: palette.primary, opacity: saving ? 0.7 : 1 },
          ]}
        >
          <Ionicons name="checkmark-circle-outline" size={18} color="#ffffff" />
          <Text style={styles.primaryBtnText}>{t.billing.saveBillBtn}</Text>
        </Pressable>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 14, gap: 12, paddingBottom: 32 },
  heading: { fontSize: 20, fontWeight: '700' },
  card: { gap: 10 },
  lbl: { fontSize: 12, fontWeight: '600' },
  miniLbl: { fontSize: 11, fontWeight: '600', marginBottom: 4 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fieldGroup: { gap: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  smallBtn: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  smallBtnText: { fontSize: 12, fontWeight: '700' },
  catalogBox: { gap: 8, marginBottom: 4 },
  itemEditor: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 8 },
  rowIdx: { fontSize: 12, fontWeight: '700' },
  rowAmt: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'], flex: 1, textAlign: 'right', marginRight: 6 },
  qtyRateRow: { flexDirection: 'row', gap: 10 },
  halfField: { flex: 1 },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    gap: 6,
  },
  secondaryBtnText: { fontSize: 13, fontWeight: '700' },
  grandTotalVal: { fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  bakiVal: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    paddingVertical: 12,
    gap: 8,
  },
  primaryBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  errText: { fontSize: 13, fontWeight: '600' },
});
