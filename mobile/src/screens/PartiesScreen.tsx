import React, { useState } from 'react';
import {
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
import type { PartyFormInput, PartySummaryRow, PartyType } from '../types/sync';

interface PartiesScreenProps {
  partyType: PartyType;
  parties: PartySummaryRow[];
  search: string;
  onSearchChange: (text: string) => void;
  onSelectParty: (partyId: string) => void;
  onCreateParty: (partyType: PartyType, input: PartyFormInput) => Promise<void>;
  palette: ShayonaPalette;
  t: MobileTranslation;
}

export function PartiesScreen({
  partyType,
  parties,
  search,
  onSearchChange,
  onSelectParty,
  onCreateParty,
  palette,
  t,
}: PartiesScreenProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const title = partyType === 'CUSTOMER' ? t.parties.customersTitle : t.parties.buyersTitle;
  const addLabel = partyType === 'CUSTOMER' ? t.parties.addCustomer : t.parties.addBuyer;
  const placeholder =
    partyType === 'CUSTOMER' ? t.parties.searchCustomers : t.parties.searchBuyers;

  const handleSave = async () => {
    setErrorMsg(null);
    setSaving(true);
    try {
      await onCreateParty(partyType, { name, phone, address });
      setName('');
      setPhone('');
      setAddress('');
      setFormOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save record.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.controls}>
        <View style={styles.titleRow}>
          <Text style={[styles.heading, { color: palette.text }]}>
            {title} ({parties.length})
          </Text>
          <Pressable
            onPress={() => {
              setFormOpen((v) => !v);
              setErrorMsg(null);
            }}
            style={[styles.addBtn, { backgroundColor: palette.primary }]}
          >
            <Ionicons name={formOpen ? 'close' : 'add'} size={16} color="#ffffff" />
            <Text style={styles.addBtnText}>{formOpen ? t.common.cancel : addLabel}</Text>
          </Pressable>
        </View>

        {formOpen ? (
          <Card palette={palette} style={styles.formCard}>
            {errorMsg ? (
              <Text style={{ color: palette.baki, fontSize: 12, fontWeight: '600' }}>
                {errorMsg}
              </Text>
            ) : null}
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={t.parties.nameLabel}
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                { backgroundColor: palette.input, borderColor: palette.border, color: palette.text },
              ]}
            />
            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder={t.parties.phoneLabel}
              placeholderTextColor={palette.textMuted}
              keyboardType="phone-pad"
              style={[
                styles.input,
                { backgroundColor: palette.input, borderColor: palette.border, color: palette.text },
              ]}
            />
            <TextInput
              value={address}
              onChangeText={setAddress}
              placeholder={t.parties.addressLabel}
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
                styles.saveBtn,
                { backgroundColor: palette.primary, opacity: saving ? 0.7 : 1 },
              ]}
            >
              <Text style={styles.addBtnText}>{t.common.save}</Text>
            </Pressable>
          </Card>
        ) : null}

        <SearchField
          value={search}
          onChangeText={onSearchChange}
          placeholder={placeholder}
          palette={palette}
        />
      </View>

      <FlatList
        data={parties}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <EmptyState
            icon="people-outline"
            title={t.common.noData}
            subtitle={t.common.syncFirstHint}
            palette={palette}
          />
        }
        renderItem={({ item }) => (
          <Pressable onPress={() => onSelectParty(item.id)}>
            <Card palette={palette} style={styles.rowCard}>
              <View style={styles.rowTop}>
                <View style={styles.nameBlock}>
                  <Text style={[styles.nameText, { color: palette.text }]}>{item.name}</Text>
                  <Text style={[styles.metaText, { color: palette.textSecondary }]}>
                    {item.phone ? `${item.phone} · ` : ''}
                    {item.totalBills} {t.common.bills}
                  </Text>
                </View>
                <StatusBadge
                  label={
                    item.totalBaki > 0
                      ? `${t.common.due}: ${formatCurrency(item.totalBaki)}`
                      : t.common.paid
                  }
                  tone={item.totalBaki > 0 ? 'baki' : 'jama'}
                  palette={palette}
                />
              </View>

              <View style={styles.ledgerLine}>
                <Text style={[styles.ledgerText, { color: palette.textSecondary }]}>
                  {t.common.billed}: {formatCurrency(item.totalAmount)}
                </Text>
                <Text style={[styles.ledgerText, { color: palette.jama }]}>
                  {t.common.jama}: {formatCurrency(item.totalJama)}
                </Text>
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
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
  },
  saveBtn: {
    alignItems: 'center',
    borderRadius: 9,
    paddingVertical: 10,
  },
  listContent: { padding: 14, gap: 10, paddingBottom: 28 },
  rowCard: { gap: 8 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  nameBlock: { flex: 1, gap: 2 },
  nameText: { fontSize: 15, fontWeight: '700' },
  metaText: { fontSize: 12 },
  ledgerLine: { flexDirection: 'row', justifyContent: 'space-between' },
  ledgerText: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
