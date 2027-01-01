// The lines of the current pickup, with the amount for each. This file is complete.
// Typed lines (source 'manual') show a "Typed" badge and their reason (rule U9).

import { FlatList, StyleSheet, Text, View } from 'react-native';
import { itemByCode, lineAmountPaise } from '../data/rates';
import { formatKg3, formatRupees } from '../ui/formatKg';

export default function PickupLinesScreen({ lines }) {
  const total = lines.reduce((sum, l) => sum + lineAmountPaise(l.grams, itemByCode(l.item).paisePerKg), 0);
  return (
    <View style={styles.wrap}>
      <FlatList
        data={lines}
        keyExtractor={(_, i) => String(i)}
        ListEmptyComponent={<Text style={styles.empty}>No lines yet.</Text>}
        renderItem={({ item: line, index }) => {
          const it = itemByCode(line.item);
          return (
            <View style={styles.line}>
              <View style={styles.left}>
                <Text style={styles.name}>
                  {index + 1}. {it.name}
                </Text>
                <Text style={styles.meta}>
                  {line.source === 'scale' ? `Scale ${line.scaleSerial}, lock #${line.lockId}` : `Reason: ${line.reason}`}
                </Text>
              </View>
              {line.source === 'manual' ? (
                <Text style={styles.badge} accessibilityLabel="Typed weight">
                  Typed
                </Text>
              ) : null}
              <View style={styles.right}>
                <Text style={styles.grams}>{formatKg3(line.grams)}</Text>
                <Text style={styles.amount}>{formatRupees(lineAmountPaise(line.grams, it.paisePerKg))}</Text>
              </View>
            </View>
          );
        }}
      />
      <View style={styles.totalRow}>
        <Text style={styles.totalLabel}>Total</Text>
        <Text style={styles.totalValue}>{formatRupees(total)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 16 },
  empty: { fontSize: 15, color: '#666', marginTop: 20 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#e4ddd2' },
  left: { flex: 1 },
  name: { fontSize: 16, fontWeight: '600', color: '#2b2b2b' },
  meta: { fontSize: 13, color: '#666', marginTop: 2 },
  badge: { fontSize: 12, fontWeight: '700', color: '#7a3e00', backgroundColor: '#ffe7c7', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
  right: { alignItems: 'flex-end', minWidth: 96 },
  grams: { fontSize: 15, color: '#2b2b2b' },
  amount: { fontSize: 15, fontWeight: '700', color: '#2b2b2b' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 14 },
  totalLabel: { fontSize: 18, fontWeight: '700' },
  totalValue: { fontSize: 18, fontWeight: '700' },
});
