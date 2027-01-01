// The Weigh screen (rules U1 to U11 in docs/weighing_rules.md).

import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useScale } from '../scale/useScale';
import { ITEMS } from '../data/rates';
import { formatKg3 } from '../ui/formatKg';
import SimulatorPanel from './SimulatorPanel';

const { COMMANDS } = require('../scale/constants');

const STATE_UI = {
  DISCONNECTED: { icon: '○', text: 'Scale not connected.', badge: 'WAIT', bg: '#f0ece6', border: '#c9c0b2' },
  WAIT_INFO: { icon: '…', text: 'Checking the scale...', badge: 'WAIT', bg: '#f0ece6', border: '#c9c0b2' },
  NEEDS_ZERO: { icon: '⚖', text: 'Take everything off the hook, then press Zero.', badge: 'WAIT', bg: '#fff4e0', border: '#d49b35' },
  IDLE: { icon: '🪝', text: 'Hang the bag on the hook.', badge: 'WAIT', bg: '#f5f2ec', border: '#c9c0b2' },
  MEASURING: { icon: '⏳', text: 'Hold still...', badge: 'WAIT', bg: '#eef4ff', border: '#4a7ec7' },
  LOCKED: { icon: '🔒', text: 'Locked. Add it to the pickup.', badge: 'STABLE', bg: '#e6f5ec', border: '#2f6b4f' },
  OVERLOAD: { icon: '⚠', text: 'Too heavy. Split it into two weighings.', badge: 'WAIT', bg: '#fdeaea', border: '#c23b3b' },
  SIGNAL_LOST: { icon: '📶', text: 'Scale signal lost. Keep the phone close to the scale.', badge: 'WAIT', bg: '#fff4e0', border: '#d49b35' },
  WRONG_SCALE: { icon: '✕', text: 'This is not your scale.', badge: 'WAIT', bg: '#fdeaea', border: '#c23b3b' },
  FAULT: { icon: '⚠', text: 'The scale has a fault. Use a spare scale or type the weight.', badge: 'WAIT', bg: '#fdeaea', border: '#c23b3b' },
};

const WARNING_TEXT = {
  LOW_BATTERY: 'Battery is low. Charge the scale soon.',
  BATTERY_CRITICAL: 'Battery critical! Charge the scale now.',
  CALIBRATION_DUE: 'Scale calibration is due.',
  OLD_FIRMWARE: 'Old scale firmware: hold steady a little longer.',
  HOLD_MODE: 'Release HOLD on the scale',
  UNIT_LB: 'Scale was in lb; switching to kg.',
};

const MANUAL_REASONS = [
  'Scale not charged',
  'Scale broken',
  'Item too big for the hook',
  'No Bluetooth signal',
];

export default function WeighScreen({ transport, assignedSerial, onAddLine, lineCount, lines = [], onOpenLines }) {
  const { snapshot, sendCommand, reconnect, disconnect, connection, commandLog, commandFailed } = useScale(
    transport,
    assignedSerial,
  );
  const [item, setItem] = useState('NP');
  const [addedLockId, setAddedLockId] = useState(null);
  const [showDetails, setShowDetails] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [manualGrams, setManualGrams] = useState('');
  const [manualReason, setManualReason] = useState(MANUAL_REASONS[0]);
  const [manualError, setManualError] = useState('');
  const announcedLockIdRef = useRef(null);

  useEffect(() => {
    if (snapshot && snapshot.lock && snapshot.lock.id !== announcedLockIdRef.current) {
      announcedLockIdRef.current = snapshot.lock.id;
      AccessibilityInfo.announceForAccessibility(`Locked ${formatKg3(snapshot.lock.grams)}`);
    }
  }, [snapshot]);

  if (!snapshot) return null;

  const isLocked = snapshot.state === 'LOCKED' && snapshot.lock;
  const isWrongScale = snapshot.state === 'WRONG_SCALE';
  const displayGrams = isLocked ? snapshot.lock.grams : snapshot.liveGrams;
  const stateInfo = STATE_UI[snapshot.state] || STATE_UI.DISCONNECTED;
  const alreadyAdded = isLocked && addedLockId === snapshot.lock.id;
  const typedCount = lines.filter((l) => l.source === 'manual').length;
  const activeWarnings = snapshot.warnings.filter((w) => WARNING_TEXT[w]);

  function handleAdd() {
    if (!isLocked || alreadyAdded) return;
    setAddedLockId(snapshot.lock.id);
    onAddLine({
      item,
      grams: snapshot.lock.grams,
      source: 'scale',
      lockId: snapshot.lock.id,
      scaleSerial: snapshot.serial,
    });
  }

  function handleManualSubmit() {
    const g = Number(manualGrams.trim());
    if (!Number.isInteger(g) || g < 1 || g > 30000) {
      setManualError('Enter a whole number from 1 to 30000 grams.');
      return;
    }
    setManualError('');
    onAddLine({
      item,
      grams: g,
      source: 'manual',
      reason: manualReason,
    });
    setManualGrams('');
    setShowManual(false);
  }

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <View style={styles.headerRow}>
        <Text style={styles.small}>{transport.label}</Text>
        <Pressable accessibilityRole="button" onPress={onOpenLines} style={styles.linesButton}>
          <Text style={styles.link}>Lines ({lineCount})</Text>
        </Pressable>
      </View>

      <View style={styles.itemRow}>
        {ITEMS.map((it) => (
          <Pressable
            key={it.code}
            accessibilityRole="button"
            onPress={() => setItem(it.code)}
            style={[styles.chip, item === it.code && styles.chipOn]}
          >
            <Text style={item === it.code ? styles.chipTextOn : styles.chipText}>{it.code}</Text>
          </Pressable>
        ))}
      </View>

      <View style={[styles.card, { backgroundColor: stateInfo.bg, borderColor: stateInfo.border }]}>
        <View style={styles.badgeRow}>
          <Text style={[styles.statusBadge, isLocked ? styles.badgeStable : styles.badgeWait]}>
            {isLocked ? '🔒 STABLE • Locked' : `${stateInfo.badge}`}
          </Text>
        </View>
        <Text style={styles.weight} accessibilityLiveRegion="polite">
          {formatKg3(displayGrams)}
        </Text>
        <Text style={styles.stateMessage}>
          {stateInfo.icon} {stateInfo.text}
        </Text>

        {isWrongScale ? (
          <View style={styles.wrongScaleBox}>
            <Text style={styles.wrongScaleText}>
              This scale is {snapshot.serial}. Your scale is {assignedSerial}.
            </Text>
            <Pressable accessibilityRole="button" onPress={disconnect} style={styles.secondaryBtn}>
              <Text style={styles.secondaryBtnText}>Disconnect</Text>
            </Pressable>
          </View>
        ) : null}

        {!isWrongScale && snapshot.state === 'NEEDS_ZERO' && transport.canWrite ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => sendCommand(COMMANDS.TARE)}
            style={styles.zeroBtn}
          >
            <Text style={styles.primaryBtnText}>Zero</Text>
          </Pressable>
        ) : null}

        {!isWrongScale ? (
          <Pressable
            accessibilityRole="button"
            disabled={!isLocked || alreadyAdded}
            onPress={handleAdd}
            style={[styles.addBtn, (!isLocked || alreadyAdded) && styles.addBtnDisabled]}
          >
            <Text style={styles.primaryBtnText}>{alreadyAdded ? 'Added' : 'Add to pickup'}</Text>
          </Pressable>
        ) : null}
      </View>

      {connection.phase === 'waiting' ? (
        <View style={styles.notice}>
          <Text style={styles.noticeText}>Trying again in {connection.retryInSeconds} s</Text>
        </View>
      ) : null}

      {connection.phase === 'gave_up' ? (
        <Pressable accessibilityRole="button" onPress={reconnect} style={styles.secondaryBtn}>
          <Text style={styles.secondaryBtnText}>Reconnect</Text>
        </Pressable>
      ) : null}

      {commandFailed ? (
        <View style={styles.warnBox}>
          <Text style={styles.warnText}>⚠ The scale is not answering.</Text>
        </View>
      ) : null}

      {activeWarnings.map((w) => (
        <View key={w} style={styles.warnBox}>
          <Text style={styles.warnText}>⚠ {WARNING_TEXT[w]}</Text>
        </View>
      ))}

      <View style={styles.footerRow}>
        <Pressable accessibilityRole="button" onPress={() => setShowManual((v) => !v)} style={styles.linkBtn}>
          <Text style={styles.link}>Type the weight instead</Text>
        </Pressable>
        <Text style={styles.small}>Typed lines today: {typedCount}</Text>
      </View>

      {showManual ? (
        <View style={styles.manualCard}>
          <Text style={styles.sectionTitle}>Type weight manually</Text>
          <TextInput
            value={manualGrams}
            onChangeText={setManualGrams}
            keyboardType="number-pad"
            placeholder="Grams (1 to 30000)"
            style={styles.input}
          />
          <View style={styles.reasonList}>
            {MANUAL_REASONS.map((r) => (
              <Pressable
                key={r}
                accessibilityRole="button"
                onPress={() => setManualReason(r)}
                style={[styles.reasonChip, manualReason === r && styles.chipOn]}
              >
                <Text style={manualReason === r ? styles.chipTextOn : styles.chipText}>{r}</Text>
              </Pressable>
            ))}
          </View>
          {manualError ? <Text style={styles.errorText}>{manualError}</Text> : null}
          <Pressable accessibilityRole="button" onPress={handleManualSubmit} style={styles.addBtn}>
            <Text style={styles.primaryBtnText}>Save typed weight</Text>
          </Pressable>
        </View>
      ) : null}

      <Pressable accessibilityRole="button" onPress={() => setShowDetails((v) => !v)} style={styles.linkBtn}>
        <Text style={styles.link}>{showDetails ? 'Hide Details' : 'Details'}</Text>
      </Pressable>

      {showDetails ? (
        <View style={styles.detailsBox}>
          <Text style={styles.sectionTitle}>Last commands</Text>
          {commandLog.length === 0 ? (
            <Text style={styles.small}>No commands sent yet.</Text>
          ) : (
            commandLog.map((c) => (
              <Text key={c.id} style={styles.small}>
                {c.name} (seq {c.seq}): {c.status}
              </Text>
            ))
          )}
        </View>
      ) : null}

      {transport.kind === 'simulator' ? <SimulatorPanel sim={transport} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 12 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  small: { fontSize: 13, color: '#5c554c', flexShrink: 1 },
  linesButton: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'flex-end', paddingHorizontal: 8 },
  itemRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 48, minWidth: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: '#ccc', backgroundColor: '#fff' },
  chipOn: { backgroundColor: '#2f6b4f', borderColor: '#2f6b4f' },
  chipText: { fontSize: 14, fontWeight: '600', color: '#333' },
  chipTextOn: { fontSize: 14, fontWeight: '600', color: '#fff' },
  card: { padding: 18, borderRadius: 14, borderWidth: 2, gap: 10 },
  badgeRow: { flexDirection: 'row' },
  statusBadge: { fontSize: 13, fontWeight: '700', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, overflow: 'hidden' },
  badgeStable: { backgroundColor: '#2f6b4f', color: '#fff' },
  badgeWait: { backgroundColor: '#e4ddd2', color: '#3b342b' },
  weight: { fontSize: 58, fontWeight: '800', color: '#1f1d1a', fontVariant: ['tabular-nums'] },
  stateMessage: { fontSize: 16, fontWeight: '600', color: '#2b2b2b' },
  addBtn: { minHeight: 48, minWidth: 48, backgroundColor: '#2f6b4f', justifyContent: 'center', alignItems: 'center', borderRadius: 10, paddingHorizontal: 16 },
  addBtnDisabled: { backgroundColor: '#a8b5ad' },
  zeroBtn: { minHeight: 48, minWidth: 48, backgroundColor: '#b56e14', justifyContent: 'center', alignItems: 'center', borderRadius: 10, paddingHorizontal: 16 },
  primaryBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondaryBtn: { minHeight: 48, minWidth: 48, backgroundColor: '#fff', borderWidth: 1, borderColor: '#2f6b4f', justifyContent: 'center', alignItems: 'center', borderRadius: 10, paddingHorizontal: 16 },
  secondaryBtnText: { color: '#2f6b4f', fontSize: 16, fontWeight: '700' },
  wrongScaleBox: { gap: 10 },
  wrongScaleText: { fontSize: 15, fontWeight: '700', color: '#8f2424' },
  notice: { padding: 10, borderRadius: 8, backgroundColor: '#eef4ff' },
  noticeText: { fontSize: 14, color: '#284a7e', fontWeight: '600' },
  warnBox: { padding: 10, borderRadius: 8, backgroundColor: '#fff4e0', borderWidth: 1, borderColor: '#e3bd72' },
  warnText: { fontSize: 14, color: '#6b4500', fontWeight: '600' },
  footerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  linkBtn: { minHeight: 48, justifyContent: 'center' },
  link: { color: '#2f6b4f', fontSize: 15, fontWeight: '700' },
  manualCard: { padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#d8cfbf', backgroundColor: '#fff', gap: 10 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#2b2b2b' },
  input: { minHeight: 48, borderWidth: 1, borderColor: '#ccc', borderRadius: 8, paddingHorizontal: 12, fontSize: 16 },
  reasonList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  reasonChip: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: '#ccc' },
  errorText: { color: '#b3261e', fontSize: 13, fontWeight: '600' },
  detailsBox: { padding: 12, borderRadius: 10, backgroundColor: '#f4efe6', gap: 4 },
});
