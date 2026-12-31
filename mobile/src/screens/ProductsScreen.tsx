import React, { useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Card, EmptyState, SearchField, StatusBadge } from '../components/UiPrimitives';
import { formatCurrency } from '../domain/currency';
import type { MobileTranslation } from '../localization/translations';
import type { ShayonaPalette } from '../theme/tokens';
import type { ProductFormInput, SnapshotProductRow } from '../types/sync';

interface ProductsScreenProps {
  products: SnapshotProductRow[];
  search: string;
  onSearchChange: (text: string) => void;
  onCreateProduct: (input: ProductFormInput) => Promise<void>;
  onUpdateProduct: (productId: string, input: ProductFormInput) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  palette: ShayonaPalette;
  t: MobileTranslation;
}

export function ProductsScreen({
  products,
  search,
  onSearchChange,
  onCreateProduct,
  onUpdateProduct,
  onDeleteProduct,
  palette,
  t,
}: ProductsScreenProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('KG');
  const [rateRupees, setRateRupees] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const openAdd = () => {
    setEditingId(null);
    setName('');
    setUnit('KG');
    setRateRupees('');
    setDescription('');
    setErrorMsg(null);
    setFormOpen((v) => !v);
  };

  const openEdit = (item: SnapshotProductRow) => {
    setEditingId(item.id);
    setName(item.name);
    setUnit(item.unit);
    setRateRupees((item.sellingRate / 100).toFixed(2));
    setDescription(item.description ?? '');
    setErrorMsg(null);
    setFormOpen(true);
  };

  const handleSave = async () => {
    setErrorMsg(null);
    const parsedRate = Number.parseFloat(rateRupees);
    if (!Number.isFinite(parsedRate) || parsedRate < 0) {
      setErrorMsg('Selling rate must be zero or greater.');
      return;
    }
    const input: ProductFormInput = {
      name,
      unit,
      sellingRate: Math.round(parsedRate * 100),
      description,
    };
    setSaving(true);
    try {
      if (editingId) {
        await onUpdateProduct(editingId, input);
      } else {
        await onCreateProduct(input);
      }
      setFormOpen(false);
      setEditingId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save product.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (item: SnapshotProductRow) => {
    Alert.alert(t.products.deleteConfirmTitle, `${t.products.deleteConfirmMsg}\n(${item.name})`, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await onDeleteProduct(item.id);
            } catch (err) {
              setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
            }
          })();
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.controls}>
        <View style={styles.titleRow}>
          <Text style={[styles.heading, { color: palette.text }]}>
            {t.products.title} ({products.length})
          </Text>
          <Pressable
            onPress={openAdd}
            style={[styles.addBtn, { backgroundColor: palette.primary }]}
          >
            <Ionicons name={formOpen ? 'close' : 'add'} size={16} color="#ffffff" />
            <Text style={styles.addBtnText}>
              {formOpen ? t.common.cancel : t.products.addProduct}
            </Text>
          </Pressable>
        </View>

        {formOpen ? (
          <Card palette={palette} style={styles.formCard}>
            <Text style={[styles.formTitle, { color: palette.text }]}>
              {editingId ? t.products.editProduct : t.products.addProduct}
            </Text>
            {errorMsg ? (
              <Text style={{ color: palette.baki, fontSize: 12, fontWeight: '600' }}>
                {errorMsg}
              </Text>
            ) : null}
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={t.products.nameLabel}
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                { backgroundColor: palette.input, borderColor: palette.border, color: palette.text },
              ]}
            />
            <View style={styles.rowGap}>
              <TextInput
                value={unit}
                onChangeText={setUnit}
                placeholder={t.products.unitLabel}
                placeholderTextColor={palette.textMuted}
                style={[
                  styles.input,
                  styles.half,
                  { backgroundColor: palette.input, borderColor: palette.border, color: palette.text },
                ]}
              />
              <TextInput
                value={rateRupees}
                onChangeText={setRateRupees}
                placeholder={t.products.rateLabel}
                placeholderTextColor={palette.textMuted}
                keyboardType="decimal-pad"
                style={[
                  styles.input,
                  styles.half,
                  { backgroundColor: palette.input, borderColor: palette.border, color: palette.text },
                ]}
              />
            </View>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder={t.products.descLabel}
              placeholderTextColor={palette.textMuted}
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

        <SearchField
          value={search}
          onChangeText={onSearchChange}
          placeholder={t.products.searchPlaceholder}
          palette={palette}
        />
      </View>

      <FlatList
        data={products}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <EmptyState
            icon="cube-outline"
            title={t.common.noData}
            subtitle={t.common.syncFirstHint}
            palette={palette}
          />
        }
        renderItem={({ item }) => (
          <Card palette={palette} style={styles.rowCard}>
            <View style={styles.rowTop}>
              <View style={styles.left}>
                <Text style={[styles.name, { color: palette.text }]}>{item.name}</Text>
                {item.description ? (
                  <Text style={[styles.desc, { color: palette.textSecondary }]}>
                    {item.description}
                  </Text>
                ) : null}
              </View>
              <View style={styles.right}>
                <Text style={[styles.rate, { color: palette.text }]}>
                  {formatCurrency(item.sellingRate)}
                </Text>
                <StatusBadge label={item.unit} tone="neutral" palette={palette} />
              </View>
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
  rowGap: { flexDirection: 'row', gap: 8 },
  half: { flex: 1 },
  saveBtn: { alignItems: 'center', borderRadius: 9, paddingVertical: 10 },
  listContent: { padding: 14, gap: 10, paddingBottom: 28 },
  rowCard: { gap: 6 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  left: { flex: 1, gap: 2 },
  name: { fontSize: 15, fontWeight: '700' },
  desc: { fontSize: 12 },
  right: { alignItems: 'flex-end', gap: 4 },
  rate: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  itemActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 14, paddingTop: 4 },
  iconAct: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  actText: { fontSize: 12, fontWeight: '600' },
});
