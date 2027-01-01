// useScale(transport, assignedSerial) connects a transport to the pipeline and gives the
// Weigh screen a fresh snapshot after every event.
// Rules C1 to C5 and U5 to U8 in docs/weighing_rules.md.

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

const { ScalePipeline } = require('./pipeline');
const { encodeCommand, AckTracker } = require('./commands');
const { reconnectDelayMs } = require('./reconnect');
const { COMMANDS, RULES, ACK_STATUS } = require('./constants');

const CMD_NAMES = {
  [COMMANDS.TARE]: 'TARE',
  [COMMANDS.SET_UNIT]: 'SET_UNIT',
  [COMMANDS.GET_INFO]: 'GET_INFO',
};

const STATUS_NAMES = {
  [ACK_STATUS.OK]: 'OK',
  [ACK_STATUS.BUSY]: 'BUSY',
  [ACK_STATUS.REFUSED]: 'REFUSED',
};

export function useScale(transport, assignedSerial) {
  const [snapshot, setSnapshot] = useState(null);
  const [connection, setConnection] = useState({ phase: 'connecting', retryInSeconds: null, failures: 0 });
  const [commandLog, setCommandLog] = useState([]);
  const [commandFailed, setCommandFailed] = useState(false);

  const pipelineRef = useRef(null);
  const trackerRef = useRef(null);
  const seqRef = useRef(1);
  const payloadsRef = useRef(new Map());
  const startedAtRef = useRef(Date.now());
  const failuresRef = useRef(0);
  const unitSetSentRef = useRef(false);
  const manualDisconnectRef = useRef(false);
  const appBackgroundRef = useRef(false);
  const unmountedRef = useRef(false);
  const retryTimerRef = useRef(null);
  const countdownTimerRef = useRef(null);
  const logIdRef = useRef(1);

  const pushLog = useCallback((entry) => {
    setCommandLog((prev) => [{ id: logIdRef.current++, ...entry }, ...prev].slice(0, 5));
  }, []);

  const clearRetryTimers = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
  }, []);

  const writeCommand = useCallback(
    (command, payload = []) => {
      if (!transport || !transport.canWrite) return;
      const seq = seqRef.current & 0xff;
      seqRef.current = (seqRef.current + 1) & 0xff;
      const bytes = encodeCommand(command, seq, payload);
      const t = Date.now() - startedAtRef.current;
      payloadsRef.current.set(`${command}:${seq}`, payload);
      transport.write(bytes);
      if (trackerRef.current) {
        trackerRef.current.sent(command, seq, t);
      }
      pushLog({
        command,
        name: CMD_NAMES[command] || `0x${command.toString(16)}`,
        seq,
        status: 'sent',
      });
    },
    [transport, pushLog],
  );

  useEffect(() => {
    if (!transport) return undefined;
    unmountedRef.current = false;
    manualDisconnectRef.current = false;
    appBackgroundRef.current = false;
    failuresRef.current = 0;
    unitSetSentRef.current = false;

    const startedAt = Date.now();
    startedAtRef.current = startedAt;
    const now = () => Date.now() - startedAt;

    const pipeline = new ScalePipeline({ assignedSerial });
    const tracker = new AckTracker();
    pipelineRef.current = pipeline;
    trackerRef.current = tracker;
    setSnapshot(pipeline.snapshot());
    setCommandLog([]);
    setCommandFailed(false);
    setConnection({ phase: 'connecting', retryInSeconds: null, failures: 0 });

    const scheduleReconnect = () => {
      if (unmountedRef.current || manualDisconnectRef.current || appBackgroundRef.current) return;
      if (transport.kind === 'replay') {
        setConnection({ phase: 'closed', retryInSeconds: null, failures: 0 });
        return;
      }
      failuresRef.current += 1;
      const failures = failuresRef.current;
      const delay = reconnectDelayMs(failures);
      if (delay === null) {
        setConnection({ phase: 'gave_up', retryInSeconds: null, failures });
        return;
      }
      let remainingSec = Math.ceil(delay / 1000);
      setConnection({ phase: 'waiting', retryInSeconds: remainingSec, failures });
      clearRetryTimers();
      countdownTimerRef.current = setInterval(() => {
        remainingSec -= 1;
        if (remainingSec > 0) {
          setConnection((prev) => (prev.phase === 'waiting' ? { ...prev, retryInSeconds: remainingSec } : prev));
        }
      }, 1000);
      retryTimerRef.current = setTimeout(async () => {
        clearRetryTimers();
        if (unmountedRef.current || manualDisconnectRef.current || appBackgroundRef.current) return;
        setConnection({ phase: 'connecting', retryInSeconds: null, failures });
        const ok = await transport.connect();
        if (!ok && !unmountedRef.current && !manualDisconnectRef.current && !appBackgroundRef.current) {
          scheduleReconnect();
        }
      }, delay);
    };

    const unsubscribe = transport.onEvent((ev) => {
      const t = now();
      const messages = pipeline.handle({ ...ev, t });
      const snap = pipeline.snapshot();
      setSnapshot(snap);

      if (ev.kind === 'connected') {
        clearRetryTimers();
        failuresRef.current = 0;
        unitSetSentRef.current = false;
        trackerRef.current = new AckTracker();
        payloadsRef.current.clear();
        setCommandFailed(false);
        setConnection({ phase: 'connected', retryInSeconds: null, failures: 0 });
        if (transport.canWrite) {
          writeCommand(COMMANDS.GET_INFO, []);
        }
        return;
      }

      if (ev.kind === 'disconnected') {
        if (manualDisconnectRef.current || appBackgroundRef.current || unmountedRef.current) {
          setConnection({ phase: 'closed', retryInSeconds: null, failures: 0 });
        } else {
          scheduleReconnect();
        }
        return;
      }

      for (const msg of messages) {
        if (msg.kind === 'ack' && trackerRef.current) {
          const res = trackerRef.current.ack(msg);
          if (res) {
            if (res.ok) setCommandFailed(false);
            pushLog({
              command: res.command,
              name: CMD_NAMES[res.command] || `0x${res.command.toString(16)}`,
              seq: res.seq,
              status: STATUS_NAMES[res.status] || `status ${res.status}`,
            });
          }
        } else if (msg.kind === 'info' && trackerRef.current) {
          const res = trackerRef.current.resolve(COMMANDS.GET_INFO);
          if (res) {
            setCommandFailed(false);
            pushLog({
              command: res.command,
              name: CMD_NAMES[res.command] || 'GET_INFO',
              seq: res.seq,
              status: 'OK',
            });
          }
        }
      }

      if (snap.warnings.includes('UNIT_LB') && !unitSetSentRef.current && transport.canWrite) {
        unitSetSentRef.current = true;
        writeCommand(COMMANDS.SET_UNIT, [0]);
      }
    });

    transport.connect().then((ok) => {
      if (!ok && !unmountedRef.current && !manualDisconnectRef.current && !appBackgroundRef.current) {
        scheduleReconnect();
      }
    });

    const tickTimer = setInterval(() => {
      const t = now();
      pipeline.handle({ kind: 'tick', t });
      setSnapshot(pipeline.snapshot());

      if (trackerRef.current) {
        const actions = trackerRef.current.tick(t);
        for (const act of actions) {
          if (act.action === 'resend' && transport.canWrite) {
            const payload = payloadsRef.current.get(`${act.command}:${act.seq}`) || [];
            transport.write(encodeCommand(act.command, act.seq, payload));
            pushLog({
              command: act.command,
              name: CMD_NAMES[act.command] || `0x${act.command.toString(16)}`,
              seq: act.seq,
              status: `resend (${act.attempt})`,
            });
          } else if (act.action === 'fail') {
            setCommandFailed(true);
            pushLog({
              command: act.command,
              name: CMD_NAMES[act.command] || `0x${act.command.toString(16)}`,
              seq: act.seq,
              status: 'failed',
            });
          }
        }
      }
    }, RULES.TICK_MS);

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background') {
        appBackgroundRef.current = true;
        clearRetryTimers();
        transport.disconnect();
      } else if (nextState === 'active' && appBackgroundRef.current) {
        appBackgroundRef.current = false;
        failuresRef.current = 0;
        setConnection({ phase: 'connecting', retryInSeconds: null, failures: 0 });
        transport.connect().then((ok) => {
          if (!ok && !unmountedRef.current && !manualDisconnectRef.current && !appBackgroundRef.current) {
            scheduleReconnect();
          }
        });
      }
    });

    return () => {
      unmountedRef.current = true;
      clearRetryTimers();
      clearInterval(tickTimer);
      appStateSub.remove();
      unsubscribe();
      transport.disconnect();
    };
  }, [transport, assignedSerial, clearRetryTimers, pushLog, writeCommand]);

  const sendCommand = useCallback(
    (command, payload = []) => {
      writeCommand(command, payload);
    },
    [writeCommand],
  );

  const reconnect = useCallback(() => {
    if (!transport) return;
    clearRetryTimers();
    manualDisconnectRef.current = false;
    failuresRef.current = 0;
    setConnection({ phase: 'connecting', retryInSeconds: null, failures: 0 });
    transport.connect().then((ok) => {
      if (!ok && !unmountedRef.current && !manualDisconnectRef.current && !appBackgroundRef.current) {
        setConnection({ phase: 'gave_up', retryInSeconds: null, failures: 6 });
      }
    });
  }, [transport, clearRetryTimers]);

  const disconnect = useCallback(() => {
    if (!transport) return;
    manualDisconnectRef.current = true;
    clearRetryTimers();
    transport.disconnect();
    setConnection({ phase: 'closed', retryInSeconds: null, failures: 0 });
  }, [transport, clearRetryTimers]);

  return { snapshot, sendCommand, reconnect, disconnect, connection, commandLog, commandFailed };
}
