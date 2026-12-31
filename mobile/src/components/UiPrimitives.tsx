import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ShayonaPalette } from '../theme/tokens';

export function Card({
  palette,
  style,
  children,
}: {
  palette: ShayonaPalette;
  style?: ViewStyle;
  children: React.ReactNode;
}) {
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: palette.surface,
          borderColor: palette.border,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function StatusBadge({
  label,
  tone,
  palette,
}: {
  label: string;
  tone: 'jama' | 'baki' | 'neutral' | 'expense';
  palette: ShayonaPalette;
}) {
  const colors =
    tone === 'jama'
      ? { bg: palette.jamaBg, border: palette.jamaBorder, text: palette.jama }
      : tone === 'baki'
        ? { bg: palette.bakiBg, border: palette.bakiBorder, text: palette.baki }
        : tone === 'expense'
          ? { bg: palette.expenseBg, border: palette.expenseBorder, text: palette.expense }
          : { bg: palette.surfaceSubtle, border: palette.border, text: palette.textSecondary };

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: colors.bg, borderColor: colors.border },
      ]}
    >
      <Text style={[styles.badgeText, { color: colors.text }]}>{label}</Text>
    </View>
  );
}

export function FilterChip({
  label,
  active,
  onPress,
  palette,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  palette: ShayonaPalette;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: active ? palette.accentSoft : palette.surface,
          borderColor: active ? palette.primary : palette.border,
        },
      ]}
    >
      <Text
        style={[
          styles.chipText,
          { color: active ? palette.accentText : palette.textSecondary },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function SearchField({
  value,
  onChangeText,
  placeholder,
  palette,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  palette: ShayonaPalette;
}) {
  return (
    <View
      style={[
        styles.searchBox,
        { backgroundColor: palette.input, borderColor: palette.border },
      ]}
    >
      <Ionicons name="search-outline" size={18} color={palette.textMuted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={palette.textMuted}
        style={[styles.searchInput, { color: palette.text }]}
        autoCapitalize="none"
        autoCorrect={false}
      />
      {value.length > 0 && (
        <Pressable onPress={() => onChangeText('')} hitSlop={8}>
          <Ionicons name="close-circle" size={18} color={palette.textMuted} />
        </Pressable>
      )}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  subtitle,
  palette,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  palette: ShayonaPalette;
}) {
  return (
    <Card palette={palette} style={styles.emptyCard}>
      <Ionicons name={icon} size={30} color={palette.textMuted} />
      <Text style={[styles.emptyTitle, { color: palette.text }]}>{title}</Text>
      {subtitle ? (
        <Text style={[styles.emptySubtitle, { color: palette.textSecondary }]}>
          {subtitle}
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 8,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 42,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 6,
  },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 28,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '600',
    marginTop: 4,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
});
