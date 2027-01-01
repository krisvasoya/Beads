import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { openMobileDatabase, type SqlDatabase } from './src/db/driver';
import {
  createExpenseOffline,
  createInvoiceOffline,
  createPartyOffline,
  createProductOffline,
  deleteExpenseOffline,
  deletePartyOffline,
  deleteProductOffline,
  dismissOutboxEntry,
  getConflictComparison,
  getOutboxCounts,
  inspectDiscardImpact,
  listOutboxEntries,
  recordPaymentOffline,
  recoverInFlightOutbox,
  resolveConflictKeepLaptop,
  resolveConflictKeepMine,
  retryOutboxEntry,
  updateExpenseOffline,
  updatePartyOffline,
  updateProductOffline,
} from './src/db/offlineMutations';
import { initializeDatabase } from './src/db/schema';
import {
  getDashboardSummary,
  getInvoiceDetail,
  getPartyDetail,
  getShopProfile,
  listExpenses,
  listInvoices,
  listParties,
  listProducts,
} from './src/db/snapshotStore';
import { getDateRangeForPreset, type DateFilterPreset } from './src/domain/dateUtils';
import { getTranslations } from './src/localization/translations';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { ExpensesScreen } from './src/screens/ExpensesScreen';
import { InvoiceDetailScreen } from './src/screens/InvoiceDetailScreen';
import { InvoicesScreen } from './src/screens/InvoicesScreen';
import { NewBillScreen } from './src/screens/NewBillScreen';
import { PartiesScreen } from './src/screens/PartiesScreen';
import { PartyDetailScreen } from './src/screens/PartyDetailScreen';
import { ProductsScreen } from './src/screens/ProductsScreen';
import { formatSyncErrorText, SyncScreen, type AttentionViewItem } from './src/screens/SyncScreen';
import {
  loadLanguagePreference,
  loadPairingConfig,
  loadPairingToken,
  loadThemePreference,
  parsePairingQrPayload,
  saveLanguagePreference,
  savePairingConfig,
  savePairingToken,
  saveThemePreference,
  unpairPreservingPendingChanges,
  type AppLanguage,
  type ThemeMode,
} from './src/services/pairingStore';
import { pingDesktop, SyncClientError } from './src/services/syncClient';
import { appSyncCoordinator } from './src/services/syncCoordinator';
import { DARK_PALETTE, LIGHT_PALETTE } from './src/theme/tokens';
import type {
  CreateOfflineInvoiceInput,
  DashboardSummaryData,
  ExpenseFormInput,
  InvoiceDetailData,
  InvoiceListRow,
  PartyDetailData,
  PartyFormInput,
  PartySummaryRow,
  PartyType,
  ProductFormInput,
  RecordOfflinePaymentInput,
  ShopProfileRow,
  SnapshotExpenseRow,
  SnapshotProductRow,
  StoredPairingConfig,
} from './src/types/sync';

type MainTab =
  | 'dashboard'
  | 'newBill'
  | 'invoices'
  | 'customers'
  | 'buyers'
  | 'products'
  | 'expenses'
  | 'sync';

const TAB_ITEMS: { key: MainTab; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'dashboard', icon: 'grid-outline' },
  { key: 'newBill', icon: 'add-circle-outline' },
  { key: 'invoices', icon: 'document-text-outline' },
  { key: 'customers', icon: 'people-outline' },
  { key: 'buyers', icon: 'business-outline' },
  { key: 'products', icon: 'cube-outline' },
  { key: 'expenses', icon: 'wallet-outline' },
  { key: 'sync', icon: 'sync-outline' },
];

function MainApp() {
  const systemScheme = useColorScheme();
  const [db, setDb] = useState<SqlDatabase | null>(null);
  const [booting, setBooting] = useState(true);

  const [language, setLanguage] = useState<AppLanguage>('en');
  const [themeMode, setThemeMode] = useState<ThemeMode>('system');
  const [activeTab, setActiveTab] = useState<MainTab>('dashboard');
  const [dataRevision, setDataRevision] = useState(0);

  // Pairing, outbox & sync state
  const [pairing, setPairing] = useState<StoredPairingConfig | null>(null);
  const [hasToken, setHasToken] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [checkingPing, setCheckingPing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [attentionItems, setAttentionItems] = useState<AttentionViewItem[]>([]);
  const [syncBanner, setSyncBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Local browse data & filters
  const [profile, setProfile] = useState<ShopProfileRow | null>(null);
  const [dashPreset, setDashPreset] = useState<DateFilterPreset>('ALL');
  const [dashboard, setDashboard] = useState<DashboardSummaryData | null>(null);

  const [invSearch, setInvSearch] = useState('');
  const [invPartyFilter, setInvPartyFilter] = useState<'ALL' | PartyType>('ALL');
  const [invStatusFilter, setInvStatusFilter] = useState<'ALL' | 'PAID' | 'BAKI'>('ALL');
  const [invoices, setInvoices] = useState<InvoiceListRow[]>([]);

  const [customerSearch, setCustomerSearch] = useState('');
  const [customers, setCustomers] = useState<PartySummaryRow[]>([]);

  const [buyerSearch, setBuyerSearch] = useState('');
  const [buyers, setBuyers] = useState<PartySummaryRow[]>([]);

  const [productSearch, setProductSearch] = useState('');
  const [products, setProducts] = useState<SnapshotProductRow[]>([]);

  const [expensePreset, setExpensePreset] = useState<DateFilterPreset>('ALL');
  const [expenses, setExpenses] = useState<SnapshotExpenseRow[]>([]);

  // Detail drilldowns
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceDetailData | null>(null);
  const [selectedParty, setSelectedParty] = useState<PartyDetailData | null>(null);

  const effectiveDark =
    themeMode === 'dark' || (themeMode === 'system' && systemScheme === 'dark');
  const palette = effectiveDark ? DARK_PALETTE : LIGHT_PALETTE;
  const t = useMemo(() => getTranslations(language), [language]);

  const performSyncWithCreds = useCallback(
    async (
      database: SqlDatabase,
      cfg: StoredPairingConfig,
      token: string,
      currentT: ReturnType<typeof getTranslations>,
      silentOnError: boolean,
    ) => {
      if (appSyncCoordinator.isRunning()) {
        return;
      }
      setSyncing(true);
      try {
        const outcome = await appSyncCoordinator.runSync(database, cfg, token);
        if (outcome.skippedAlreadyRunning) {
          return;
        }
        if (outcome.latestSnapshot) {
          setPairing({
            ...cfg,
            shopName: outcome.latestSnapshot.profile.shopName || cfg.shopName,
            lastSyncAt: outcome.latestSnapshot.generatedAt,
          });
        }
        setDataRevision((r) => r + 1);
        if (outcome.attentionCount > 0) {
          setSyncBanner({
            type: 'error',
            text: `${currentT.sync.needsAttentionTitle}: ${outcome.attentionCount}`,
          });
        } else {
          setSyncBanner({ type: 'success', text: currentT.sync.syncSuccess });
        }
      } catch (err) {
        setDataRevision((r) => r + 1);
        if (!silentOnError) {
          const message =
            err instanceof SyncClientError
              ? formatSyncErrorText(err.code, err.message, currentT)
              : currentT.sync.errors.SERVER_ERROR;
          setSyncBanner({ type: 'error', text: message });
        }
      } finally {
        setSyncing(false);
      }
    },
    [],
  );

  // Initialize local SQLite + SecureStore once on startup
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const database = await openMobileDatabase();
        await initializeDatabase(database);
        await recoverInFlightOutbox(database);
        const [savedLang, savedTheme, savedPairing, savedToken] = await Promise.all([
          loadLanguagePreference(database),
          loadThemePreference(database),
          loadPairingConfig(database),
          loadPairingToken(),
        ]);
        if (!active) return;
        setDb(database);
        setLanguage(savedLang);
        setThemeMode(savedTheme);
        setPairing(savedPairing);
        setHasToken(Boolean(savedToken));
        setDataRevision((r) => r + 1);
        setBooting(false);

        if (savedPairing && savedToken) {
          await performSyncWithCreds(
            database,
            savedPairing,
            savedToken,
            getTranslations(savedLang),
            true,
          );
        }
      } catch {
        if (active) setBooting(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [performSyncWithCreds]);

  // Reload SQLite views + outbox counts whenever snapshot, local mutations, or filters change
  useEffect(() => {
    if (!db) return;
    let active = true;
    (async () => {
      const dashRange = getDateRangeForPreset(dashPreset);
      const expRange = getDateRangeForPreset(expensePreset);
      const [
        prof,
        dash,
        invRows,
        custRows,
        buyRows,
        prodRows,
        expRows,
        counts,
        conflicts,
        rejections,
      ] = await Promise.all([
        getShopProfile(db),
        getDashboardSummary(db, dashRange.startDate, dashRange.endDate),
        listInvoices(db, {
          search: invSearch,
          partyType: invPartyFilter,
          paymentStatus: invStatusFilter,
        }),
        listParties(db, 'CUSTOMER', customerSearch),
        listParties(db, 'BUYER', buyerSearch),
        listProducts(db, productSearch),
        listExpenses(db, expRange.startDate, expRange.endDate),
        getOutboxCounts(db),
        listOutboxEntries(db, 'CONFLICT'),
        listOutboxEntries(db, 'REJECTED'),
      ]);
      if (!active) return;
      const mergedAttention = [...conflicts, ...rejections];
      const enrichedAttention: AttentionViewItem[] = await Promise.all(
        mergedAttention.map(async (entry) => ({
          entry,
          comparison: await getConflictComparison(db, entry),
          discardImpact: await inspectDiscardImpact(db, entry.id),
        })),
      );
      if (!active) return;
      setProfile(prof);
      setDashboard(dash);
      setInvoices(invRows);
      setCustomers(custRows);
      setBuyers(buyRows);
      setProducts(prodRows);
      setExpenses(expRows);
      setPendingCount(counts.pending);
      setAttentionItems(enrichedAttention);
    })();
    return () => {
      active = false;
    };
  }, [
    db,
    dataRevision,
    dashPreset,
    invSearch,
    invPartyFilter,
    invStatusFilter,
    customerSearch,
    buyerSearch,
    productSearch,
    expensePreset,
  ]);

  // Handle Android back button when inside Invoice/Party Detail
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (selectedInvoice) {
        setSelectedInvoice(null);
        return true;
      }
      if (selectedParty) {
        setSelectedParty(null);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [selectedInvoice, selectedParty]);

  const bumpRefresh = () => setDataRevision((r) => r + 1);

  const handleOpenInvoice = async (invoiceId: string) => {
    if (!db) return;
    const detail = await getInvoiceDetail(db, invoiceId);
    if (detail) {
      setSelectedInvoice(detail);
    }
  };

  const handleOpenParty = async (partyType: PartyType, partyId: string) => {
    if (!db) return;
    const detail = await getPartyDetail(db, partyType, partyId);
    if (detail) {
      setSelectedParty(detail);
    }
  };

  const handleCreateParty = async (partyType: PartyType, input: PartyFormInput) => {
    if (!db) return;
    await createPartyOffline(db, partyType, input);
    bumpRefresh();
  };

  const handleUpdateParty = async (partyType: PartyType, partyId: string, input: PartyFormInput) => {
    if (!db) return;
    await updatePartyOffline(db, partyType, partyId, input);
    const refreshed = await getPartyDetail(db, partyType, partyId);
    setSelectedParty(refreshed);
    bumpRefresh();
  };

  const handleDeleteParty = async (partyType: PartyType, partyId: string) => {
    if (!db) return;
    await deletePartyOffline(db, partyType, partyId);
    setSelectedParty(null);
    bumpRefresh();
  };

  const handleCreateProduct = async (input: ProductFormInput) => {
    if (!db) return;
    await createProductOffline(db, input);
    bumpRefresh();
  };

  const handleUpdateProduct = async (productId: string, input: ProductFormInput) => {
    if (!db) return;
    await updateProductOffline(db, productId, input);
    bumpRefresh();
  };

  const handleDeleteProduct = async (productId: string) => {
    if (!db) return;
    await deleteProductOffline(db, productId);
    bumpRefresh();
  };

  const handleCreateExpense = async (input: ExpenseFormInput) => {
    if (!db) return;
    await createExpenseOffline(db, input);
    bumpRefresh();
  };

  const handleUpdateExpense = async (expenseId: string, input: ExpenseFormInput) => {
    if (!db) return;
    await updateExpenseOffline(db, expenseId, input);
    bumpRefresh();
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (!db) return;
    await deleteExpenseOffline(db, expenseId);
    bumpRefresh();
  };

  const handleSaveOfflineBill = async (input: CreateOfflineInvoiceInput) => {
    if (!db || !pairing) {
      throw new Error(t.billing.pairRequiredMsg);
    }
    const created = await createInvoiceOffline(db, pairing.prefix, input);
    bumpRefresh();
    setActiveTab('invoices');
    setSelectedInvoice(created);
  };

  const handleRecordOfflinePayment = async (input: RecordOfflinePaymentInput) => {
    if (!db) return;
    const updated = await recordPaymentOffline(db, input);
    setSelectedInvoice(updated);
    if (selectedParty) {
      const refreshedParty = await getPartyDetail(
        db,
        selectedParty.party.partyType,
        selectedParty.party.id,
      );
      setSelectedParty(refreshedParty);
    }
    bumpRefresh();
  };

  const handleLanguageChange = async (next: AppLanguage) => {
    setLanguage(next);
    if (db) {
      await saveLanguagePreference(db, next);
    }
  };

  const handleThemeChange = async (next: ThemeMode) => {
    setThemeMode(next);
    if (db) {
      await saveThemePreference(db, next);
    }
  };

  const handlePairQrRaw = async (rawJson: string) => {
    if (!db) return;
    try {
      const payload = parsePairingQrPayload(rawJson);
      await savePairingToken(payload.token);
      const nextCfg: StoredPairingConfig = {
        ip: payload.ip,
        port: payload.port,
        prefix: payload.prefix,
        shopName: payload.shopName,
        lastSyncAt: null,
      };
      await savePairingConfig(db, nextCfg);
      setPairing(nextCfg);
      setHasToken(true);
      await performSyncWithCreds(db, nextCfg, payload.token, t, false);
    } catch (err) {
      const text = err instanceof Error ? err.message : t.sync.errors.INVALID_RESPONSE;
      setSyncBanner({ type: 'error', text });
    }
  };

  const handleSyncNow = async () => {
    if (!db || !pairing) return;
    const token = await loadPairingToken();
    if (!token) {
      setHasToken(false);
      setSyncBanner({ type: 'error', text: t.sync.errors.TOKEN_REVOKED });
      return;
    }
    await performSyncWithCreds(db, pairing, token, t, false);
  };

  const handleTestPing = async () => {
    if (!pairing) return;
    const token = await loadPairingToken();
    if (!token) {
      setHasToken(false);
      setSyncBanner({ type: 'error', text: t.sync.errors.TOKEN_REVOKED });
      return;
    }
    setCheckingPing(true);
    try {
      await pingDesktop(pairing.ip, pairing.port, token);
      setSyncBanner({ type: 'success', text: t.sync.pingSuccess });
    } catch (err) {
      const msg =
        err instanceof SyncClientError
          ? formatSyncErrorText(err.code, err.message, t)
          : t.sync.errors.UNREACHABLE;
      setSyncBanner({ type: 'error', text: msg });
    } finally {
      setCheckingPing(false);
    }
  };

  const handleRetryOutbox = async (outboxId: string) => {
    if (!db) return;
    await retryOutboxEntry(db, outboxId);
    bumpRefresh();
  };

  const handleKeepMine = async (outboxId: string) => {
    if (!db) return;
    await resolveConflictKeepMine(db, outboxId);
    bumpRefresh();
  };

  const handleKeepLaptop = async (outboxId: string) => {
    if (!db) return;
    await resolveConflictKeepLaptop(db, outboxId);
    bumpRefresh();
  };

  const handleDismissOutbox = async (outboxId: string) => {
    if (!db) return;
    await dismissOutboxEntry(db, outboxId);
    bumpRefresh();
  };

  const handleUnpair = async () => {
    if (!db) return;
    const { preservedOutboxCount } = await unpairPreservingPendingChanges(db);
    setPairing(null);
    setHasToken(false);
    setSelectedInvoice(null);
    setSelectedParty(null);
    setSyncBanner(
      preservedOutboxCount > 0
        ? { type: 'error', text: `${t.sync.pendingUnpairPreserved} (${preservedOutboxCount})` }
        : null,
    );
    bumpRefresh();
  };

  const shopTitle = profile?.shopName || pairing?.shopName || t.appName;
  const totalOutboxBadge = pendingCount + attentionItems.length;

  if (booting) {
    return (
      <SafeAreaView style={[styles.centerBoot, { backgroundColor: palette.bg }]}>
        <ActivityIndicator size="large" color={palette.primary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.shell, { backgroundColor: palette.bg }]} edges={['top', 'bottom']}>
      <StatusBar style={effectiveDark ? 'light' : 'dark'} />

      {/* Header bar matching desktop chrome */}
      <View
        style={[
          styles.header,
          { backgroundColor: palette.chrome, borderBottomColor: palette.border },
        ]}
      >
        <View style={styles.headerBrand}>
          <Text style={[styles.headerTitle, { color: palette.text }]} numberOfLines={1}>
            {shopTitle}
          </Text>
          <Text style={[styles.headerSub, { color: palette.primary }]} numberOfLines={1}>
            {t.offlineBadge}
            {totalOutboxBadge > 0 ? ` · ${totalOutboxBadge}` : ''}
          </Text>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            onPress={() => void handleLanguageChange(language === 'en' ? 'gu' : 'en')}
            style={[
              styles.headerBtn,
              { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.headerBtnText, { color: palette.text }]}>
              {language === 'en' ? 'ગુજરાતી' : 'EN'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => void handleThemeChange(effectiveDark ? 'light' : 'dark')}
            style={[
              styles.headerIconBtn,
              { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
            ]}
          >
            <Ionicons
              name={effectiveDark ? 'sunny-outline' : 'moon-outline'}
              size={16}
              color={palette.text}
            />
          </Pressable>

          <Pressable
            onPress={() => {
              setSelectedInvoice(null);
              setSelectedParty(null);
              setActiveTab('sync');
            }}
            style={[
              styles.headerIconBtn,
              {
                backgroundColor:
                  attentionItems.length > 0
                    ? palette.bakiBg
                    : pairing && hasToken
                      ? palette.accentSoft
                      : palette.warningBg,
                borderColor:
                  attentionItems.length > 0
                    ? palette.baki
                    : pairing && hasToken
                      ? palette.primary
                      : palette.warning,
              },
            ]}
          >
            <Ionicons
              name={
                attentionItems.length > 0
                  ? 'alert-circle-outline'
                  : syncing
                    ? 'sync'
                    : pairing && hasToken
                      ? 'wifi-outline'
                      : 'qr-code-outline'
              }
              size={16}
              color={
                attentionItems.length > 0
                  ? palette.baki
                  : pairing && hasToken
                    ? palette.accentText
                    : palette.warning
              }
            />
          </Pressable>
        </View>
      </View>

      {/* Main workspace */}
      <View style={styles.body}>
        {selectedInvoice ? (
          <InvoiceDetailScreen
            detail={selectedInvoice}
            onBack={() => setSelectedInvoice(null)}
            onRecordPayment={handleRecordOfflinePayment}
            palette={palette}
            t={t}
          />
        ) : selectedParty ? (
          <PartyDetailScreen
            detail={selectedParty}
            onBack={() => setSelectedParty(null)}
            onOpenInvoice={(id) => void handleOpenInvoice(id)}
            onUpdateParty={handleUpdateParty}
            onDeleteParty={handleDeleteParty}
            palette={palette}
            t={t}
          />
        ) : activeTab === 'dashboard' ? (
          <DashboardScreen
            summary={dashboard}
            preset={dashPreset}
            onPresetChange={setDashPreset}
            lastSyncAt={pairing?.lastSyncAt ?? null}
            isPaired={Boolean(pairing && hasToken)}
            onOpenInvoice={(id) => void handleOpenInvoice(id)}
            onOpenSync={() => setActiveTab('sync')}
            palette={palette}
            t={t}
          />
        ) : activeTab === 'newBill' ? (
          <NewBillScreen
            prefix={pairing?.prefix ?? null}
            customers={customers}
            buyers={buyers}
            products={products}
            onSaveBill={handleSaveOfflineBill}
            onOpenSync={() => setActiveTab('sync')}
            palette={palette}
            t={t}
          />
        ) : activeTab === 'invoices' ? (
          <InvoicesScreen
            invoices={invoices}
            search={invSearch}
            onSearchChange={setInvSearch}
            partyFilter={invPartyFilter}
            onPartyFilterChange={setInvPartyFilter}
            statusFilter={invStatusFilter}
            onStatusFilterChange={setInvStatusFilter}
            onSelectInvoice={(id) => void handleOpenInvoice(id)}
            palette={palette}
            t={t}
          />
        ) : activeTab === 'customers' ? (
          <PartiesScreen
            partyType="CUSTOMER"
            parties={customers}
            search={customerSearch}
            onSearchChange={setCustomerSearch}
            onSelectParty={(id) => void handleOpenParty('CUSTOMER', id)}
            onCreateParty={handleCreateParty}
            palette={palette}
            t={t}
          />
        ) : activeTab === 'buyers' ? (
          <PartiesScreen
            partyType="BUYER"
            parties={buyers}
            search={buyerSearch}
            onSearchChange={setBuyerSearch}
            onSelectParty={(id) => void handleOpenParty('BUYER', id)}
            onCreateParty={handleCreateParty}
            palette={palette}
            t={t}
          />
        ) : activeTab === 'products' ? (
          <ProductsScreen
            products={products}
            search={productSearch}
            onSearchChange={setProductSearch}
            onCreateProduct={handleCreateProduct}
            onUpdateProduct={handleUpdateProduct}
            onDeleteProduct={handleDeleteProduct}
            palette={palette}
            t={t}
          />
        ) : activeTab === 'expenses' ? (
          <ExpensesScreen
            expenses={expenses}
            preset={expensePreset}
            onPresetChange={setExpensePreset}
            onCreateExpense={handleCreateExpense}
            onUpdateExpense={handleUpdateExpense}
            onDeleteExpense={handleDeleteExpense}
            palette={palette}
            t={t}
          />
        ) : (
          <SyncScreen
            pairing={pairing}
            hasToken={hasToken}
            syncing={syncing}
            checkingPing={checkingPing}
            pendingCount={pendingCount}
            attentionItems={attentionItems}
            statusMessage={syncBanner}
            language={language}
            themeMode={themeMode}
            onChangeLanguage={(l) => void handleLanguageChange(l)}
            onChangeTheme={(th) => void handleThemeChange(th)}
            onPairQrRaw={handlePairQrRaw}
            onSyncNow={handleSyncNow}
            onTestPing={handleTestPing}
            onKeepMine={handleKeepMine}
            onKeepLaptop={handleKeepLaptop}
            onRetryOutbox={handleRetryOutbox}
            onDismissOutbox={handleDismissOutbox}
            onUnpair={handleUnpair}
            palette={palette}
            t={t}
          />
        )}
      </View>

      {/* Bottom tab bar across all 8 screens */}
      <View
        style={[
          styles.tabBarWrap,
          { backgroundColor: palette.chrome, borderTopColor: palette.border },
        ]}
      >
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabBar}>
          {TAB_ITEMS.map((item) => {
            const active = !selectedInvoice && !selectedParty && activeTab === item.key;
            const showDot = item.key === 'sync' && totalOutboxBadge > 0;
            return (
              <Pressable
                key={item.key}
                onPress={() => {
                  setSelectedInvoice(null);
                  setSelectedParty(null);
                  setActiveTab(item.key);
                }}
                style={[
                  styles.tabItem,
                  active ? { backgroundColor: palette.accentSoft } : undefined,
                ]}
              >
                <View style={styles.tabIconWrap}>
                  <Ionicons
                    name={item.icon}
                    size={18}
                    color={active ? palette.accentText : palette.textSecondary}
                  />
                  {showDot ? (
                    <View
                      style={[
                        styles.tabDot,
                        {
                          backgroundColor:
                            attentionItems.length > 0 ? palette.baki : palette.expense,
                        },
                      ]}
                    />
                  ) : null}
                </View>
                <Text
                  style={[
                    styles.tabLabel,
                    { color: active ? palette.accentText : palette.textSecondary },
                  ]}
                  numberOfLines={1}
                >
                  {t.tabs[item.key]}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <MainApp />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  centerBoot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  shell: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerBrand: { flex: 1, gap: 1 },
  headerTitle: { fontSize: 16, fontWeight: '700' },
  headerSub: { fontSize: 11, fontWeight: '600' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headerBtn: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  headerBtnText: { fontSize: 12, fontWeight: '700' },
  headerIconBtn: {
    borderWidth: 1,
    borderRadius: 8,
    padding: 6,
  },
  body: { flex: 1 },
  tabBarWrap: { borderTopWidth: 1 },
  tabBar: { paddingHorizontal: 8, paddingVertical: 6, gap: 4 },
  tabItem: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    minWidth: 74,
    gap: 2,
  },
  tabIconWrap: { position: 'relative' },
  tabDot: {
    position: 'absolute',
    top: -1,
    right: -4,
    width: 7,
    height: 7,
    borderRadius: 99,
  },
  tabLabel: { fontSize: 11, fontWeight: '600' },
});
