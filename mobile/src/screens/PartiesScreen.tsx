import React from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { Card, EmptyState, SearchField, StatusBadge } from '../components/UiPrimitives';
import { formatCurrency } from '../domain/currency';
import type { MobileTranslation } from '../localization/translations';
import type { ShayonaPalette } from '../theme/tokens';
import type { PartySummaryRow, PartyType } from '../types/sync';

interface PartiesScreenProps {
  partyType: PartyType;
  parties: PartySummaryRow[];
  search: string;
  onSearchChange: (text: string) => void;
  onSelectParty: (partyId: string) => void;
  palette: ShayonaPalette;
  t: MobileTranslation;
}

export function PartiesScreen({
  partyType,
  parties,
  search,
  onSearchChange,
  onSelectParty,
  palette,
  t,
}: PartiesScreenProps) {
  const title = partyType === 'CUSTOMER' ? t.parties.customersTitle : t.parties.buyersTitle;
  const placeholder =
    partyType === 'CUSTOMER' ? t.parties.searchCustomers : t.parties.searchBuyers;

  return (
    <View style={styles.container}>
      <View style={styles.controls}>
        <Text style={[styles.heading, { color: palette.text }]}>
          {title} ({parties.length})
        </Text>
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
  heading: { fontSize: 20, fontWeight: '700' },
  listContent: { padding: 14, gap: 10, paddingBottom: 28 },
  rowCard: { gap: 8 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  nameBlock: { flex: 1, gap: 2 },
  nameText: { fontSize: 15, fontWeight: '700' },
  metaText: { fontSize: 12 },
  ledgerLine: { flexDirection: 'row', justifyContent: 'space-between' },
  ledgerText: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
