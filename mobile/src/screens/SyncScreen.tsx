import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';

import { Card, EmptyState, FilterChip, StatusBadge } from '../components/UiPrimitives';
import type { MobileTranslation } from '../localization/translations';
import type { AppLanguage, ThemeMode } from '../services/pairingStore';
import type { SyncErrorCode } from '../services/syncClient';
import type { ShayonaPalette } from '../theme/tokens';
import type {
  ConflictComparison,
  DiscardImpact,
  OutboxEntryRow,
  StoredPairingConfig,
} from '../types/sync';

export interface AttentionViewItem {
  entry: OutboxEntryRow;
  comparison: ConflictComparison;
  discardImpact: DiscardImpact;
}

interface SyncScreenProps {
  pairing: StoredPairingConfig | null;
  hasToken: boolean;
  syncing: boolean;
  checkingPing: boolean;
  pendingCount: number;
  attentionItems: AttentionViewItem[];
  statusMessage: { type: 'success' | 'error'; text: string } | null;
  language: AppLanguage;
  themeMode: ThemeMode;
  onChangeLanguage: (lang: AppLanguage) => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onPairQrRaw: (rawJson: string) => Promise<void>;
  onSyncNow: () => Promise<void>;
  onTestPing: () => Promise<void>;
  onKeepMine: (outboxId: string) => Promise<void>;
  onKeepLaptop: (outboxId: string) => Promise<void>;
  onRetryOutbox: (outboxId: string) => Promise<void>;
  onDismissOutbox: (outboxId: string) => Promise<void>;
  onUnpair: () => Promise<void>;
  palette: ShayonaPalette;
  t: MobileTranslation;
}

export function formatSyncErrorText(
  code: SyncErrorCode | null,
  fallback: string,
  t: MobileTranslation,
): string {
  if (!code) return fallback;
  return t.sync.errors[code] ?? fallback;
}

export function SyncScreen({
  pairing,
  hasToken,
  syncing,
  checkingPing,
  pendingCount,
  attentionItems,
  statusMessage,
  language,
  themeMode,
  onChangeLanguage,
  onChangeTheme,
  onPairQrRaw,
  onSyncNow,
  onTestPing,
  onKeepMine,
  onKeepLaptop,
  onRetryOutbox,
  onDismissOutbox,
  onUnpair,
  palette,
  t,
}: SyncScreenProps) {
  const [scannerOpen, setScannerOpen] = useState(false);
  const [manualJson, setManualJson] = useState('');
  const [permission, requestPermission] = useCameraPermissions();

  const isPaired = Boolean(pairing && hasToken);

  const handleOpenScanner = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) {
        return;
      }
    }
    setScannerOpen(true);
  };

  const handleBarcodeScanned = async ({ data }: { data: string }) => {
    setScannerOpen(false);
    await onPairQrRaw(data);
  };

  const handleManualPair = async () => {
    if (!manualJson.trim()) return;
    await onPairQrRaw(manualJson.trim());
    setManualJson('');
  };

  const confirmUnpair = () => {
    const hasUnsynced = pendingCount + attentionItems.length > 0;
    Alert.alert(
      t.sync.unpairConfirmTitle,
      hasUnsynced ? t.sync.unpairPendingWarning : t.sync.unpairConfirmMsg,
      [
        { text: t.sync.cancel, style: 'cancel' },
        { text: t.sync.unpairBtn, style: 'destructive', onPress: () => void onUnpair() },
      ],
    );
  };

  const confirmDiscard = (item: AttentionViewItem) => {
    Alert.alert(t.sync.discardConfirmTitle, item.discardImpact.summary, [
      { text: t.sync.cancel, style: 'cancel' },
      {
        text: t.sync.discardConfirmAction,
        style: 'destructive',
        onPress: () => void onDismissOutbox(item.entry.id),
      },
    ]);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Text style={[styles.heading, { color: palette.text }]}>{t.sync.title}</Text>
      <Text style={[styles.subtitle, { color: palette.textSecondary }]}>{t.sync.subtitle}</Text>

      {statusMessage ? (
        <Card
          palette={palette}
          style={{
            backgroundColor: statusMessage.type === 'success' ? palette.jamaBg : palette.bakiBg,
            borderColor: statusMessage.type === 'success' ? palette.jamaBorder : palette.bakiBorder,
          }}
        >
          <Text
            style={{
              color: statusMessage.type === 'success' ? palette.jama : palette.baki,
              fontSize: 13,
              fontWeight: '600',
              lineHeight: 19,
            }}
          >
            {statusMessage.text}
          </Text>
        </Card>
      ) : null}

      <Card palette={palette} style={styles.card}>
        <View style={styles.statusRow}>
          <StatusBadge
            label={isPaired ? t.sync.pairedStatus : t.sync.unpairedStatus}
            tone={isPaired ? 'jama' : 'baki'}
            palette={palette}
          />
          <View style={styles.badgeGroup}>
            {pendingCount > 0 ? (
              <StatusBadge
                label={`${t.sync.pendingCountLabel}: ${pendingCount}`}
                tone="expense"
                palette={palette}
              />
            ) : null}
            {pairing ? (
              <StatusBadge label={pairing.prefix} tone="neutral" palette={palette} />
            ) : null}
          </View>
        </View>

        {isPaired && pairing ? (
          <View style={styles.metaList}>
            <View style={styles.metaRow}>
              <Text style={[styles.metaLbl, { color: palette.textSecondary }]}>
                {t.sync.shopName}
              </Text>
              <Text style={[styles.metaVal, { color: palette.text }]}>{pairing.shopName}</Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={[styles.metaLbl, { color: palette.textSecondary }]}>
                {t.sync.laptopAddress}
              </Text>
              <Text style={[styles.metaVal, { color: palette.text }]}>
                {pairing.ip}:{pairing.port}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={[styles.metaLbl, { color: palette.textSecondary }]}>
                {t.sync.lastSyncedAt}
              </Text>
              <Text style={[styles.metaVal, { color: palette.text }]}>
                {pairing.lastSyncAt
                  ? pairing.lastSyncAt.slice(0, 19).replace('T', ' ')
                  : t.sync.never}
              </Text>
            </View>

            <View style={styles.actions}>
              <Pressable
                onPress={() => void onSyncNow()}
                disabled={syncing || checkingPing}
                style={[
                  styles.primaryBtn,
                  { backgroundColor: palette.primary, opacity: syncing ? 0.7 : 1 },
                ]}
              >
                {syncing ? (
                  <ActivityIndicator color="#ffffff" size="small" />
                ) : (
                  <Ionicons name="sync-outline" size={18} color="#ffffff" />
                )}
                <Text style={styles.primaryBtnText}>
                  {syncing ? t.sync.syncing : t.sync.syncNow}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => void onTestPing()}
                disabled={syncing || checkingPing}
                style={[
                  styles.secondaryBtn,
                  { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
                ]}
              >
                <Ionicons name="pulse-outline" size={17} color={palette.text} />
                <Text style={[styles.secondaryBtnText, { color: palette.text }]}>
                  {checkingPing ? t.sync.checking : t.sync.testPing}
                </Text>
              </Pressable>

              <Pressable
                onPress={confirmUnpair}
                disabled={syncing}
                style={[
                  styles.dangerBtn,
                  { backgroundColor: palette.bakiBg, borderColor: palette.bakiBorder },
                ]}
              >
                <Ionicons name="unlink-outline" size={17} color={palette.baki} />
                <Text style={[styles.secondaryBtnText, { color: palette.baki }]}>
                  {t.sync.unpairBtn}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </Card>

      {/* Needs attention (conflicts & rejections are NEVER discarded silently) */}
      <Text style={[styles.sectionTitle, { color: palette.text }]}>
        {t.sync.needsAttentionTitle} ({attentionItems.length})
      </Text>
      {attentionItems.length === 0 ? (
        <EmptyState
          icon="checkmark-done-outline"
          title={t.sync.needsAttentionEmpty}
          palette={palette}
        />
      ) : (
        attentionItems.map((item) => {
          const { entry, comparison } = item;
          const isConflict = entry.status === 'CONFLICT';
          return (
            <Card
              key={entry.id}
              palette={palette}
              style={{ ...styles.card, borderColor: palette.bakiBorder }}
            >
              <View style={styles.statusRow}>
                <Text style={[styles.attentionTitle, { color: palette.text }]}>
                  {entry.entity.toUpperCase()} · {entry.action.toUpperCase()}
                </Text>
                <StatusBadge
                  label={isConflict ? t.sync.conflictBadge : t.sync.rejectedBadge}
                  tone="baki"
                  palette={palette}
                />
              </View>
              <Text style={[styles.attentionErr, { color: palette.baki }]}>
                {entry.errorMessage ?? 'Sync rejected by desktop.'}
              </Text>

              {isConflict ? (
                <View
                  style={[
                    styles.versionCompareBox,
                    { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
                  ]}
                >
                  <Text style={[styles.versionLine, { color: palette.text }]}>
                    {t.sync.myVersionLabel}: {comparison.mineSummary}
                  </Text>
                  <Text style={[styles.versionLine, { color: palette.textSecondary }]}>
                    {t.sync.laptopVersionLabel}:{' '}
                    {comparison.laptopSummary ?? t.sync.deletedOnLaptop}
                  </Text>
                </View>
              ) : (
                <Text style={[styles.versionLine, { color: palette.textSecondary }]}>
                  {comparison.mineSummary}
                </Text>
              )}

              <View style={styles.attentionActions}>
                {isConflict ? (
                  <>
                    <Pressable
                      onPress={() => void onKeepMine(entry.id)}
                      style={[
                        styles.smallBtn,
                        { backgroundColor: palette.accentSoft, borderColor: palette.primary },
                      ]}
                    >
                      <Text style={[styles.smallBtnText, { color: palette.accentText }]}>
                        {t.sync.keepMineBtn}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => void onKeepLaptop(entry.id)}
                      style={[
                        styles.smallBtn,
                        { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
                      ]}
                    >
                      <Text style={[styles.smallBtnText, { color: palette.text }]}>
                        {t.sync.keepLaptopBtn}
                      </Text>
                    </Pressable>
                  </>
                ) : (
                  <Pressable
                    onPress={() => void onRetryOutbox(entry.id)}
                    style={[
                      styles.smallBtn,
                      { backgroundColor: palette.accentSoft, borderColor: palette.primary },
                    ]}
                  >
                    <Text style={[styles.smallBtnText, { color: palette.accentText }]}>
                      {t.sync.retryBtn}
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={() => confirmDiscard(item)}
                  style={[
                    styles.smallBtn,
                    { backgroundColor: palette.bakiBg, borderColor: palette.bakiBorder },
                  ]}
                >
                  <Text style={[styles.smallBtnText, { color: palette.baki }]}>
                    {t.sync.dismissBtn}
                  </Text>
                </Pressable>
              </View>
            </Card>
          );
        })
      )}

      {!isPaired ? (
        <Card palette={palette} style={styles.card}>
          {scannerOpen ? (
            <View style={styles.scannerWrap}>
              <CameraView
                style={styles.camera}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={handleBarcodeScanned}
              />
              <Pressable
                onPress={() => setScannerOpen(false)}
                style={[
                  styles.secondaryBtn,
                  { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
                ]}
              >
                <Text style={[styles.secondaryBtnText, { color: palette.text }]}>
                  {t.sync.closeScannerBtn}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.actions}>
              {permission && !permission.granted ? (
                <View style={styles.permissionBox}>
                  <Text style={[styles.permTitle, { color: palette.text }]}>
                    {t.sync.cameraPermissionTitle}
                  </Text>
                  <Text style={[styles.permDesc, { color: palette.textSecondary }]}>
                    {t.sync.cameraPermissionMsg}
                  </Text>
                </View>
              ) : null}

              <Pressable
                onPress={() => void handleOpenScanner()}
                style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
              >
                <Ionicons name="qr-code-outline" size={18} color="#ffffff" />
                <Text style={styles.primaryBtnText}>{t.sync.scanQrBtn}</Text>
              </Pressable>

              <Text style={[styles.pasteLabel, { color: palette.textSecondary }]}>
                {t.sync.pasteFallbackLabel}
              </Text>
              <TextInput
                value={manualJson}
                onChangeText={setManualJson}
                placeholder={t.sync.pasteFallbackPlaceholder}
                placeholderTextColor={palette.textMuted}
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                style={[
                  styles.jsonInput,
                  {
                    backgroundColor: palette.input,
                    borderColor: palette.border,
                    color: palette.text,
                  },
                ]}
              />
              <Pressable
                onPress={() => void handleManualPair()}
                style={[
                  styles.secondaryBtn,
                  { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
                ]}
              >
                <Text style={[styles.secondaryBtnText, { color: palette.text }]}>
                  {t.sync.pairFromTextBtn}
                </Text>
              </Pressable>
            </View>
          )}
        </Card>
      ) : null}

      <Card palette={palette} style={styles.card}>
        <Text style={[styles.sectionTitle, { color: palette.text }]}>
          {t.sync.appearanceTitle}
        </Text>

        <Text style={[styles.prefLbl, { color: palette.textSecondary }]}>
          {t.sync.languageLabel}
        </Text>
        <View style={styles.chipRow}>
          <FilterChip
            label="English"
            active={language === 'en'}
            onPress={() => onChangeLanguage('en')}
            palette={palette}
          />
          <FilterChip
            label="ગુજરાતી"
            active={language === 'gu'}
            onPress={() => onChangeLanguage('gu')}
            palette={palette}
          />
        </View>

        <Text style={[styles.prefLbl, { color: palette.textSecondary }]}>{t.sync.themeLabel}</Text>
        <View style={styles.chipRow}>
          <FilterChip
            label={t.common.light}
            active={themeMode === 'light'}
            onPress={() => onChangeTheme('light')}
            palette={palette}
          />
          <FilterChip
            label={t.common.dark}
            active={themeMode === 'dark'}
            onPress={() => onChangeTheme('dark')}
            palette={palette}
          />
          <FilterChip
            label={t.common.system}
            active={themeMode === 'system'}
            onPress={() => onChangeTheme('system')}
            palette={palette}
          />
        </View>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 14, gap: 12, paddingBottom: 32 },
  heading: { fontSize: 20, fontWeight: '700' },
  subtitle: { fontSize: 13, lineHeight: 18 },
  card: { gap: 12 },
  statusRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
  badgeGroup: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  metaList: { gap: 8 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  metaLbl: { fontSize: 13 },
  metaVal: { fontSize: 13, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  actions: { gap: 10, marginTop: 4 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    paddingVertical: 12,
    gap: 8,
  },
  primaryBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 11,
    gap: 8,
  },
  dangerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 11,
    gap: 8,
  },
  secondaryBtnText: { fontSize: 14, fontWeight: '600' },
  attentionTitle: { fontSize: 13, fontWeight: '700' },
  attentionErr: { fontSize: 12, lineHeight: 17 },
  versionCompareBox: { borderWidth: 1, borderRadius: 8, padding: 8, gap: 4 },
  versionLine: { fontSize: 12, fontWeight: '600', lineHeight: 17 },
  attentionActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  smallBtn: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  smallBtnText: { fontSize: 12, fontWeight: '700' },
  scannerWrap: { gap: 10 },
  camera: { width: '100%', height: 280, borderRadius: 12, overflow: 'hidden' },
  permissionBox: { gap: 4 },
  permTitle: { fontSize: 14, fontWeight: '700' },
  permDesc: { fontSize: 12, lineHeight: 17 },
  pasteLabel: { fontSize: 12, marginTop: 4 },
  jsonInput: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    minHeight: 74,
    fontSize: 12,
    textAlignVertical: 'top',
  },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  prefLbl: { fontSize: 12, fontWeight: '600' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap' },
});
