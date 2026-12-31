import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Card, EmptyState, StatusBadge } from '../components/UiPrimitives';
import { formatCurrency } from '../domain/currency';
import { formatDisplayDate } from '../domain/dateUtils';
import type { MobileTranslation } from '../localization/translations';
import type { ShayonaPalette } from '../theme/tokens';
import type { PartyDetailData, PartyFormInput, PartyType } from '../types/sync';

interface PartyDetailScreenProps {
  detail: PartyDetailData;
  onBack: () => void;
  onOpenInvoice: (invoiceId: string) => void;
  onUpdateParty: (partyType: PartyType, partyId: string, input: PartyFormInput) => Promise<void>;
  onDeleteParty: (partyType: PartyType, partyId: string) => Promise<void>;
  palette: ShayonaPalette;
  t: MobileTranslation;
}

export function PartyDetailScreen({
  detail,
  onBack,
  onOpenInvoice,
  onUpdateParty,
  onDeleteParty,
  palette,
  t,
}: PartyDetailScreenProps) {
  const { party, invoices, payments } = detail;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(party.name);
  const [phone, setPhone] = useState(party.phone ?? '');
  const [address, setAddress] = useState(party.address ?? '');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSaveEdit = async () => {
    setErrorMsg(null);
    setSaving(true);
    try {
      await onUpdateParty(party.partyType, party.id, { name, phone, address });
      setEditing(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update record.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = () => {
    Alert.alert(t.parties.deleteConfirmTitle, t.parties.deleteConfirmMsg, [
      { text: t.common.cancel, style: 'cancel' },
      {
        text: t.common.delete,
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setErrorMsg(null);
            try {
              await onDeleteParty(party.partyType, party.id);
            } catch (err) {
              setErrorMsg(err instanceof Error ? err.message : 'Delete failed.');
            }
          })();
        },
      },
    ]);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.topActionRow}>
        <Pressable
          onPress={onBack}
          style={[
            styles.backBtn,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Ionicons name="arrow-back" size={16} color={palette.text} />
          <Text style={[styles.backText, { color: palette.text }]}>{t.common.back}</Text>
        </Pressable>

        <View style={styles.actionBtns}>
          <Pressable
            onPress={() => {
              setEditing((v) => !v);
              setErrorMsg(null);
              setName(party.name);
              setPhone(party.phone ?? '');
              setAddress(party.address ?? '');
            }}
            style={[
              styles.smallBtn,
              { backgroundColor: palette.surface, borderColor: palette.border },
            ]}
          >
            <Ionicons name="create-outline" size={15} color={palette.text} />
            <Text style={[styles.smallBtnText, { color: palette.text }]}>{t.common.edit}</Text>
          </Pressable>
          <Pressable
            onPress={confirmDelete}
            style={[
              styles.smallBtn,
              { backgroundColor: palette.bakiBg, borderColor: palette.bakiBorder },
            ]}
          >
            <Ionicons name="trash-outline" size={15} color={palette.baki} />
            <Text style={[styles.smallBtnText, { color: palette.baki }]}>{t.common.delete}</Text>
          </Pressable>
        </View>
      </View>

      {errorMsg ? (
        <Card
          palette={palette}
          style={{ backgroundColor: palette.bakiBg, borderColor: palette.bakiBorder }}
        >
          <Text style={{ color: palette.baki, fontSize: 12, fontWeight: '600' }}>{errorMsg}</Text>
        </Card>
      ) : null}

      {editing ? (
        <Card palette={palette} style={styles.editCard}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>{t.parties.editParty}</Text>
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
            onPress={() => void handleSaveEdit()}
            disabled={saving}
            style={[styles.saveBtn, { backgroundColor: palette.primary, opacity: saving ? 0.7 : 1 }]}
          >
            <Text style={styles.saveBtnText}>{t.common.save}</Text>
          </Pressable>
        </Card>
      ) : null}

      <Card palette={palette} style={styles.headerCard}>
        <View style={styles.headerTop}>
          <View style={styles.headerInfo}>
            <Text style={[styles.partyName, { color: palette.text }]}>{party.name}</Text>
            {party.phone ? (
              <Text style={[styles.partyMeta, { color: palette.textSecondary }]}>
                {party.phone}
              </Text>
            ) : null}
            {party.address ? (
              <Text style={[styles.partyMeta, { color: palette.textSecondary }]}>
                {party.address}
              </Text>
            ) : null}
          </View>
          <StatusBadge
            label={party.partyType === 'BUYER' ? t.common.buyer : t.common.customer}
            tone="neutral"
            palette={palette}
          />
        </View>

        <View style={styles.totalsRow}>
          <View
            style={[
              styles.totalBox,
              { backgroundColor: palette.surfaceSubtle, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.boxLbl, { color: palette.textSecondary }]}>
              {t.parties.totalBilled}
            </Text>
            <Text style={[styles.boxVal, { color: palette.text }]}>
              {formatCurrency(party.totalAmount)}
            </Text>
          </View>
          <View
            style={[
              styles.totalBox,
              { backgroundColor: palette.jamaBg, borderColor: palette.jamaBorder },
            ]}
          >
            <Text style={[styles.boxLbl, { color: palette.jama }]}>
              {t.parties.totalJama}
            </Text>
            <Text style={[styles.boxVal, { color: palette.jama }]}>
              {formatCurrency(party.totalJama)}
            </Text>
          </View>
          <View
            style={[
              styles.totalBox,
              { backgroundColor: palette.bakiBg, borderColor: palette.bakiBorder },
            ]}
          >
            <Text style={[styles.boxLbl, { color: palette.baki }]}>
              {t.parties.totalBaki}
            </Text>
            <Text style={[styles.boxVal, { color: palette.baki }]}>
              {formatCurrency(party.totalBaki)}
            </Text>
          </View>
        </View>
      </Card>

      <Text style={[styles.sectionTitle, { color: palette.text }]}>
        {t.parties.billsList} ({invoices.length})
      </Text>
      {invoices.length === 0 ? (
        <EmptyState icon="receipt-outline" title={t.parties.noBills} palette={palette} />
      ) : (
        invoices.map((inv) => (
          <Pressable key={inv.id} onPress={() => onOpenInvoice(inv.id)}>
            <Card palette={palette} style={styles.rowCard}>
              <View style={styles.rowTop}>
                <View style={styles.rowLeft}>
                  <Text style={[styles.rowPrimary, { color: palette.text }]}>
                    #{inv.invoiceNumber}
                  </Text>
                  <StatusBadge
                    label={inv.remainingAmount === 0 ? t.common.paid : t.common.due}
                    tone={inv.remainingAmount === 0 ? 'jama' : 'baki'}
                    palette={palette}
                  />
                </View>
                <Text style={[styles.rowAmt, { color: palette.text }]}>
                  {formatCurrency(inv.totalAmount)}
                </Text>
              </View>
              <View style={styles.rowBottom}>
                <Text style={[styles.rowMeta, { color: palette.textSecondary }]}>
                  {formatDisplayDate(inv.invoiceDate)}
                </Text>
                {inv.remainingAmount > 0 ? (
                  <Text style={[styles.rowBaki, { color: palette.baki }]}>
                    {t.common.due}: {formatCurrency(inv.remainingAmount)}
                  </Text>
                ) : null}
              </View>
            </Card>
          </Pressable>
        ))
      )}

      <Text style={[styles.sectionTitle, { color: palette.text }]}>
        {t.parties.paymentsList} ({payments.length})
      </Text>
      {payments.length === 0 ? (
        <EmptyState icon="cash-outline" title={t.parties.noPayments} palette={palette} />
      ) : (
        payments.map((pay) => (
          <Pressable key={pay.id} onPress={() => onOpenInvoice(pay.invoiceId)}>
            <Card palette={palette} style={styles.rowCard}>
              <View style={styles.rowTop}>
                <Text style={[styles.rowPrimary, { color: palette.text }]}>
                  #{pay.invoiceNumber}
                </Text>
                <Text style={[styles.rowAmt, { color: palette.jama }]}>
                  +{formatCurrency(pay.amount)}
                </Text>
              </View>
              <Text style={[styles.rowMeta, { color: palette.textSecondary }]}>
                {formatDisplayDate(pay.paymentDate)}
                {pay.notes ? ` · ${pay.notes}` : ''}
              </Text>
            </Card>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 14, gap: 12, paddingBottom: 28 },
  topActionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
  },
  backText: { fontSize: 13, fontWeight: '600' },
  actionBtns: { flexDirection: 'row', gap: 6 },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 4,
  },
  smallBtnText: { fontSize: 12, fontWeight: '600' },
  editCard: { gap: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
  },
  saveBtn: { alignItems: 'center', borderRadius: 9, paddingVertical: 10 },
  saveBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '700' },
  headerCard: { gap: 12 },
  headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 },
  headerInfo: { flex: 1, gap: 2 },
  partyName: { fontSize: 20, fontWeight: '700' },
  partyMeta: { fontSize: 13 },
  totalsRow: { flexDirection: 'row', gap: 8 },
  totalBox: { flex: 1, borderWidth: 1, borderRadius: 10, padding: 10, gap: 2 },
  boxLbl: { fontSize: 11, fontWeight: '600' },
  boxVal: { fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  rowCard: { gap: 6 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowPrimary: { fontSize: 14, fontWeight: '700' },
  rowAmt: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  rowBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowMeta: { fontSize: 12 },
  rowBaki: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
