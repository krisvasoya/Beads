import React from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { Card, EmptyState, SearchField, StatusBadge } from '../components/UiPrimitives';
import { formatCurrency } from '../domain/currency';
import type { MobileTranslation } from '../localization/translations';
import type { ShayonaPalette } from '../theme/tokens';
import type { SnapshotProductRow } from '../types/sync';

interface ProductsScreenProps {
  products: SnapshotProductRow[];
  search: string;
  onSearchChange: (text: string) => void;
  palette: ShayonaPalette;
  t: MobileTranslation;
}

export function ProductsScreen({
  products,
  search,
  onSearchChange,
  palette,
  t,
}: ProductsScreenProps) {
  return (
    <View style={styles.container}>
      <View style={styles.controls}>
        <Text style={[styles.heading, { color: palette.text }]}>
          {t.products.title} ({products.length})
        </Text>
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
  listContent: { padding: 14, gap: 10, paddingBottom: 28 },
  rowCard: { gap: 4 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  left: { flex: 1, gap: 2 },
  name: { fontSize: 15, fontWeight: '700' },
  desc: { fontSize: 12 },
  right: { alignItems: 'flex-end', gap: 4 },
  rate: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
