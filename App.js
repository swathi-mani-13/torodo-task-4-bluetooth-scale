// Taraazu Agent (fictional) - Bluetooth scale starter for Torodo Task 4.
//
// Copy this file over the App.js that create-expo-app made for you.
// Screens: Setup (choose a pretend scale) -> Weigh -> Lines.
// This file is complete; you may change it if your design needs to.

import { useEffect, useMemo, useState } from 'react';
import { BackHandler, Platform, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import ScaleSetupScreen from './src/screens/ScaleSetupScreen';
import WeighScreen from './src/screens/WeighScreen';
import PickupLinesScreen from './src/screens/PickupLinesScreen';
import agent from './src/data/agent';

const { SimulatorTransport } = require('./src/transport/SimulatorTransport');
const { ReplayTransport } = require('./src/transport/ReplayTransport');

const TITLES = { setup: 'Choose a scale', weigh: 'Weigh', lines: 'Pickup lines' };

export default function App() {
  const [stack, setStack] = useState(['setup']);
  const [choice, setChoice] = useState(null);
  const [lines, setLines] = useState([]);
  const screen = stack[stack.length - 1];

  // A new transport object for every choice, so each visit starts clean.
  const transport = useMemo(() => {
    if (!choice) return null;
    if (choice.kind === 'simulator') return new SimulatorTransport(choice.options);
    return new ReplayTransport(choice.session, { speed: 1 });
  }, [choice]);

  const goBack = () => {
    if (stack.length <= 1) return false;
    if (screen === 'weigh') setChoice(null);
    setStack(stack.slice(0, -1));
    return true;
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => sub.remove();
  });

  let body = null;
  if (screen === 'setup') {
    body = (
      <ScaleSetupScreen
        onChoose={(c) => {
          setChoice({ ...c, openedAt: Date.now() });
          setStack(['setup', 'weigh']);
        }}
      />
    );
  } else if (screen === 'weigh' && transport) {
    body = (
      <WeighScreen
        transport={transport}
        assignedSerial={agent.assignedScaleSerial}
        lineCount={lines.length}
        lines={lines}
        onAddLine={(line) => setLines((old) => [...old, line])}
        onOpenLines={() => setStack([...stack, 'lines'])}
      />
    );
  } else if (screen === 'lines') {
    body = <PickupLinesScreen lines={lines} />;
  }

  return (
    <View style={styles.app}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.topBar}>
        {stack.length > 1 ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={goBack} style={styles.backButton}>
            <Text style={styles.backText}>{'< Back'}</Text>
          </Pressable>
        ) : (
          <View style={styles.backButton} />
        )}
        <Text style={styles.title} numberOfLines={1}>
          {TITLES[screen]}
        </Text>
      </View>
      <View style={styles.body}>{body}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: '#faf7f2', paddingTop: Platform.OS === 'android' ? 32 : 48 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#e4ddd2',
  },
  backButton: { width: 80, minHeight: 48, justifyContent: 'center' },
  backText: { fontSize: 16, color: '#2f6b4f', fontWeight: '600' },
  title: { flex: 1, fontSize: 18, fontWeight: '700', color: '#2b2b2b' },
  body: { flex: 1 },
});
