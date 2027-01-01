// Buttons that drive the Simulator transport, for testing and for your screen recording.
// This file is complete. It is shown on the Weigh screen only when the transport is the
// simulator. Each button changes the pretend scale, not your app.

import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

export default function SimulatorPanel({ sim }) {
  const [lastAction, setLastAction] = useState('');

  const actions = [
    ['Hang 4.22 kg bag', () => sim.hang(4220)],
    ['Add 1.5 kg on the hook', () => sim.hang(1500)],
    ['Hang 180 g item', () => sim.hang(180)],
    ['Take everything off', () => sim.removeAll()],
    ['Hang 34 kg sack', () => sim.hang(34000)],
    ['Sling on hook (350 g)', () => sim.setOffset(350)],
    ['Remove sling', () => sim.setOffset(0)],
    ['Scale to lb', () => sim.setLb(true)],
    ['Scale to kg', () => sim.setLb(false)],
    ['Press HOLD', () => sim.setHold(true)],
    ['Release HOLD', () => sim.setHold(false)],
    ['Battery 12%', () => sim.setBattery(12)],
    ['Battery 4%', () => sim.setBattery(4)],
    ['Battery 80%', () => sim.setBattery(80)],
    ['Lose signal 3 s', () => sim.loseSignal(3000)],
    ['Lose next 2 commands', () => sim.loseNextCommands(2)],
    ['Lose next 3 commands', () => sim.loseNextCommands(3)],
    ['Drop the link (scale away 6 s)', () => sim.dropLink(6000)],
    ['Drop the link (scale away 60 s)', () => sim.dropLink(60000)],
    ['Calibration due', () => sim.calibrationDue()],
    ['Sensor fault', () => sim.sensorFault()],
  ];

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>Simulator (pretend scale)</Text>
      <Text style={styles.note}>{lastAction ? `Last: ${lastAction}` : 'Tap a button to change the pretend scale.'}</Text>
      <View style={styles.grid}>
        {actions.map(([label, run]) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            onPress={() => {
              run();
              setLastAction(label);
            }}
            style={styles.button}
          >
            <Text style={styles.buttonText}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { marginTop: 18, padding: 12, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: '#9a8f7d', backgroundColor: '#f4efe6' },
  title: { fontSize: 15, fontWeight: '700', color: '#4a4237' },
  note: { fontSize: 13, color: '#6b6153', marginTop: 2, marginBottom: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#fff', borderWidth: 1, borderColor: '#d8cfbf' },
  buttonText: { fontSize: 14, color: '#3b342b' },
});
