// Choose which pretend scale to use. This file is complete.
// The simulator answers commands; the recordings play back exactly what a real scale sent.

import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import demoSessions from '../data/demoSessions';
import agent from '../data/agent';

export const SCALE_CHOICES = [
  { key: 'sim-mine', kind: 'simulator', title: 'Simulator: my scale', detail: `${agent.assignedScaleSerial}, firmware 1.3`, options: { serial: agent.assignedScaleSerial, firmware: [1, 3] } },
  { key: 'sim-other', kind: 'simulator', title: "Simulator: somebody else's scale", detail: 'H30K0533, firmware 1.3', options: { serial: 'H30K0533', firmware: [1, 3] } },
  { key: 'sim-old', kind: 'simulator', title: 'Simulator: spare scale with old firmware', detail: `${agent.assignedScaleSerial}, firmware 1.2`, options: { serial: agent.assignedScaleSerial, firmware: [1, 2] } },
  ...demoSessions.map((s) => ({ key: `replay-${s.id}`, kind: 'replay', title: `Recording ${s.id}`, detail: s.title, session: s })),
];

export default function ScaleSetupScreen({ onChoose }) {
  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Text style={styles.hello}>
        {agent.firstName} ({agent.agentCode}), ward {agent.ward}
      </Text>
      <Text style={styles.label}>Your scale: {agent.assignedScaleSerial}</Text>
      <Text style={styles.label}>Choose a scale to connect to</Text>
      {SCALE_CHOICES.map((c) => (
        <Pressable key={c.key} accessibilityRole="button" style={styles.choice} onPress={() => onChoose(c)}>
          <Text style={styles.title}>{c.title}</Text>
          <Text style={styles.detail}>{c.detail}</Text>
        </Pressable>
      ))}
      <Text style={styles.note}>
        Recordings come from the scale pilot (data/sessions/). Recordings for other agents expect a different scale, so
        S06 shows a wrong scale on purpose.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, gap: 10 },
  hello: { fontSize: 18, fontWeight: '700', color: '#2b2b2b' },
  label: { fontSize: 14, fontWeight: '700', color: '#555', marginTop: 6 },
  choice: { minHeight: 56, justifyContent: 'center', backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#e4ddd2', padding: 14 },
  title: { fontSize: 16, fontWeight: '700', color: '#2b2b2b' },
  detail: { fontSize: 14, color: '#666', marginTop: 2 },
  note: { fontSize: 13, color: '#777', marginTop: 8 },
});
