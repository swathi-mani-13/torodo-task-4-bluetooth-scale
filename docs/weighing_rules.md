# Taraazu Agent - weighing with the Bluetooth scale (rules v1.0)

Taraazu Dry Waste Co-operative (fictional), Surat. Owner: app team. Agreed with the field supervisors and the audit team on 4 Dec 2026.

From January, agents will not type weights any more. The weight on every receipt line must come from the agent's own Tolmaap H30 scale (fictional), locked by the app. Typing a weight is still possible, but only with a reason, and supervisors review every typed line.

These rules say exactly how the app reads the scale. The tests in `test/` and the golden sessions follow them. Rule numbers are used in the tests, the README and the disputes.

- Section P: putting frames back together - `src/scale/FrameAssembler.js` (and `crc8.js`)
- Section M: decoding frames into messages - `src/scale/decodeFrame.js` (and `units.js`)
- Section W: the weighing session - `src/scale/WeighSession.js`
- Section C: commands to the scale - `src/scale/commands.js`
- Section U: what the agent sees - `src/scale/useScale.js`, `src/screens/WeighScreen.js` (and `reconnect.js`)

The numbers in these rules are also in `src/scale/constants.js`. Use the names from that file.

---

## P. Putting frames back together

`FrameAssembler` keeps the bytes it has not used yet in a buffer. `push(chunk)` adds the new bytes to the end of the buffer, then repeats the checks below until it has to wait for more bytes. It returns the frames it found, in order.

**P1 Find the start.** If the first byte in the buffer is not `0xA5`, throw it away and add 1 to `stats.bytesDiscarded`. Repeat.

**P2 Check LEN.** If there are fewer than 2 bytes, wait. If LEN is more than 32, this `0xA5` was not the start of a frame: throw away this one byte (count it) and go back to P1.

**P3 Wait for the whole frame.** A frame is LEN + 5 bytes. If the buffer is shorter, wait for the next notification. Keep the bytes.

**P4 Check the CRC** (CRC-8/SMBUS, `docs/scale_protocol.md` section 4) over LEN, TYPE, SEQ and PAYLOAD. If it does not match the last byte: add 1 to `stats.badChecksum`, throw away **only the `0xA5` byte** (count it in `bytesDiscarded`) and go back to P1. A real frame may start inside the damaged bytes, so do not skip the whole length.

**P5 Hand over the frame.** If the CRC matches, return `{ type, seq, payload }` (payload is a `Uint8Array` of exactly LEN bytes), add 1 to `stats.framesOk`, remove the frame's bytes from the buffer and go back to P1.

**P6 Reset.** `reset()` is called when the scale connects and when it disconnects. Count every byte still in the buffer in `bytesDiscarded`, then empty the buffer. Bytes still waiting at the end of a recorded session are not counted.

---

## M. Decoding frames into messages

`decodeFrame(frame)` returns one plain object. It never throws.

**M1** Every message has `kind` and `seq`. The keys and their order for each kind are shown below; the tests compare whole objects.

**M2 WEIGHT** (TYPE `0x01`, LEN 6):
`{ kind: 'weight', seq, value, stable, overload, tare, lb, lowBattery, hold, division }`
`value` is the signed 32-bit little-endian number from payload bytes 0 to 3. The six flags are booleans from payload byte 4 (bits 0 to 5). Bits 6 and 7 are ignored. `division` is payload byte 5.

**M3 Grams.** `toGrams(value, lb)` in `units.js`:
- kg mode (`lb` is false): the value is already grams.
- lb mode: the value is in hundredths of a pound. 1 lb = 453.59237 g, so grams = value x 4.5359237, **rounded half up to a whole gram**, away from zero for negative values (-44 gives -200). Use integers: `(|value| x 45359237 + 5000000)` divided by `10000000`, rounded down, then put the sign back. You may assume |value| is below 10,000,000.

**M4 BATTERY** (`0x02`, LEN 3): `{ kind: 'battery', seq, percent, millivolts }`

**M5 INFO** (`0x03`, LEN 14): `{ kind: 'info', seq, serial, fwMajor, fwMinor, firmware, capacityKg, divisionG, model }`. `serial` is the 8 ASCII characters as a string. `firmware` is the text `major.minor`, for example `'1.10'`.

**M6 ACK** (`0x04`, LEN 2): `{ kind: 'ack', seq, command, status }`

**M7 EVENT** (`0x05`, LEN 1): `{ kind: 'event', seq, code }`

**M8 Anything else.** A TYPE that is not in the list above gives `{ kind: 'unknown', type, seq }`. A known TYPE with the wrong LEN gives `{ kind: 'invalid', type, seq }`.

---

## W. The weighing session

`WeighSession` receives four kinds of event: `connected`, `disconnected`, `tick` (every 250 ms from a timer) and `message` (one decoded message). Every event has a time `t` in milliseconds.

### States

| State | Meaning |
| --- | --- |
| `DISCONNECTED` | No Bluetooth link |
| `WAIT_INFO` | Connected; waiting for the INFO message |
| `NEEDS_ZERO` | We have not seen the scale at zero since connecting |
| `IDLE` | Ready: nothing (or under 100 g) on the hook |
| `MEASURING` | A load is on the hook; waiting for a steady reading |
| `LOCKED` | A weight is locked and can be added to the pickup |
| `OVERLOAD` | Too heavy for the scale |
| `SIGNAL_LOST` | No message for more than 2 seconds |
| `WRONG_SCALE` | This is not the agent's scale |
| `FAULT` | The scale reported a sensor fault |

### Warnings

Warnings are codes such as `NOT_ZERO`. Each code is added to `warnings` **once**, the first time it happens, and stays there. The list keeps the order in which they first happened.

### The rules

**W1 Connect.** On `connected`: state `WAIT_INFO`; forget the serial and firmware; window 1,500 ms; "zero seen" false; no last SEQ; remember `t` as the time of the last message; empty the run; no current lock; `liveGrams` null. Earlier locks stay in `locks`. The app sends GET_INFO (rule C3). WEIGHT messages that arrive before the INFO message are ignored.

**W2 Which scale?** On an INFO message: remember `serial` and `firmware`. If the serial is not the agent's assigned serial: state `WRONG_SCALE`, warning `WRONG_SCALE`, no current lock, empty run, `liveGrams` null. Otherwise, if the state is `WAIT_INFO`, it becomes `NEEDS_ZERO` (a second INFO in the same connection does not change the state).

**W3 Old firmware.** If the firmware is older than 1.3 (major below 1, or major 1 and minor below 3), the window is 2,500 ms and the warning is `OLD_FIRMWARE`. Otherwise the window is 1,500 ms. Compare the numbers, not the text: 1.10 is newer than 1.3.

**W4 Sequence numbers.** ACK messages are skipped here (they carry the app's SEQ). For every other message: if it has the same SEQ as the previous message, it is a duplicate: add 1 to `stats.duplicates` and ignore it completely. If SEQ jumped, the missing count is `(seq - lastSeq - 1) & 255`: add it to `stats.framesLost` and empty the run. Then remember this SEQ. (After `connected` there is no previous SEQ, so nothing is checked for the first message.) Unknown and invalid messages take part in this check, then add 1 to `stats.unknownFrames` and are otherwise ignored.

**W5 Zero first.** In `NEEDS_ZERO`, a weight within 20 g of zero (-20 to 20) sets "zero seen" and the state becomes `IDLE`. Any other weight gives the warning `NOT_ZERO`, and nothing else happens. The app shows a "Zero the scale" button (rule U5).

**W6 HOLD and OVERLOAD.** A WEIGHT message with the HOLD flag is ignored completely (it is an old, frozen reading), except for the warning `HOLD_MODE`. A WEIGHT message with the OVERLOAD flag: if there is a current lock it is **cancelled**; state `OVERLOAD`; empty run; `liveGrams` null; warning `OVERLOAD`. The next WEIGHT message without the flag takes the state back to `IDLE` (or to `NEEDS_ZERO` if zero has not been seen) and is then handled normally.

**W7 Light, empty and negative.** In `IDLE` or `MEASURING`: a weight below -20 g means the scale has drifted: "zero seen" becomes false, state `NEEDS_ZERO`, empty run, warning `NOT_ZERO`. A weight from -20 g to 99 g: state `IDLE`, empty run. From 100 g: state `MEASURING`.

**W8 Stable run and lock.** In `MEASURING`, only messages with the STABLE flag build a **run** (a list of `{t, grams}`). An unstable message empties the run.
- If the previous message in the run is more than 600 ms older, empty the run first.
- Add the message to the run. While the biggest and smallest grams in the run differ by more than the **tolerance** (2 divisions in grams: `toGrams(2 x division, lb)`), remove the oldest entry.
- When the newest entry is at least the window (1,500 ms, or 2,500 ms for old firmware) newer than the oldest: **lock**. The locked weight is the **lower median** of the run's grams (sort them; take the middle one, or the lower of the two middle ones). The lock is `{ id, grams, t, status: 'kept' }`; ids start at 1 and go up by 1 in each session. Add it to `locks`, make it the current lock, state `LOCKED`, empty the run.

**W9 While LOCKED.** For each WEIGHT message:
- below 50 g: the load was taken off. The lock stays `kept`; no current lock; state `IDLE`; empty run. Then continue with W7 for this message.
- STABLE and more than 50 g away from the locked weight: something was added or taken off the hook. The lock is **cancelled** (status `'cancelled'`); no current lock; state `MEASURING`; empty run. Then continue with W7 and W8 for this message, so it can start the next run.
- anything else (unstable, or within 50 g): nothing changes.

**W10 Signal lost.** Before every `tick` and `message` event: if the state is not `DISCONNECTED`, `WRONG_SCALE`, `FAULT` or `SIGNAL_LOST`, and more than 2,000 ms have passed since the last message, remember the state, change to `SIGNAL_LOST`, empty the run and warn `SIGNAL_LOST`. The next message (of any kind) takes the state back to the remembered one and is then handled normally.

**W11 Battery and events.** BATTERY at 15 % or less: warning `LOW_BATTERY`; at 5 % or less also `BATTERY_CRITICAL`. EVENT `0x10`: state `FAULT`, no current lock (earlier locks keep their status), empty run, `liveGrams` null, warning `SENSOR_FAULT`; after that every message is ignored until the next connection. EVENT `0x11`: warning `CALIBRATION_DUE` only. Other event codes are ignored. (The LOW_BATTERY flag in WEIGHT frames is not used.)

**W12 Disconnect.** On `disconnected`: state `DISCONNECTED`, empty run, no current lock, no last SEQ, `liveGrams` null. Locks stay as they are. After the next `connected`, the scale must send INFO and show zero again before anything can be locked (W1, W2, W5), even if the same bag is still on the hook.

### Order of steps for one message

Follow this order exactly. Stop at the first step that says "stop".

1. Signal check (W10).
2. If the state is `DISCONNECTED`: stop.
3. Remember `t` as the time of the last message. If the state is `SIGNAL_LOST`, go back to the remembered state.
4. If the state is `WRONG_SCALE` or `FAULT`: stop.
5. ACK: stop.
6. SEQ check (W4). A duplicate stops here.
7. Unknown or invalid: count (W4) and stop.
8. INFO: W2 and W3, stop.
9. BATTERY: W11, stop.
10. EVENT: W11, stop.
11. WEIGHT:
    1. state `WAIT_INFO`: stop.
    2. HOLD flag: warn `HOLD_MODE`, stop.
    3. grams = `toGrams(value, lb)`. If `lb`, warn `UNIT_LB`. tolerance = `toGrams(2 x division, lb)`.
    4. OVERLOAD flag: W6, stop.
    5. `liveGrams` = grams.
    6. state `OVERLOAD`: back to `IDLE` or `NEEDS_ZERO` (W6).
    7. state `LOCKED`: W9 (may stop).
    8. state `NEEDS_ZERO`: W5, stop.
    9. W7 (may stop).
    10. W8.

---

## C. Commands to the scale

**C1 Encoding.** `encodeCommand(command, seq, payload)` returns a `Uint8Array` frame: SYNC, LEN, TYPE, SEQ (`seq & 255`), payload, CRC.

**C2 Waiting for an ACK.** TARE and SET_UNIT are answered by an ACK with the same SEQ and command. `AckTracker.ack(msg)` finds the waiting command with the same `seq` **and** `command`, removes it and returns `{ command, seq, ok, status }` (`ok` is true only for status 0). If nothing matches (a stray or late ACK), it returns `null` and changes nothing.

**C3 GET_INFO.** GET_INFO is answered by an INFO frame, not an ACK. When an INFO message arrives, call `AckTracker.resolve(COMMANDS.GET_INFO)`: it removes the oldest waiting GET_INFO and returns `{ command, seq, ok: true, status: 0 }`, or `null` if none is waiting.

**C4 Timeouts.** `sent(command, seq, t)` starts waiting (attempt 1). `tick(t)` returns a list of actions. A command with no answer `timeoutMs` (800 ms) after it was last written is written again **with the same SEQ** (`{ action: 'resend', command, seq, attempt }`, attempt 2, then 3), and the clock starts again. When attempt `maxAttempts` (3) also gets no answer within 800 ms, it is removed and `{ action: 'fail', command, seq }` is returned. Using the same SEQ means a late ACK for attempt 1 still matches.

**C5 Several commands.** Each waiting command has its own clock. `tick()` returns actions in the order the commands were first sent. `pending` lists the commands still waiting, oldest first.

---

## U. What the agent sees

These rules are checked from your screen recording and your code, not by the tests.

**U1 Big, clear weight.** The live weight is shown in kg with 3 decimals (`formatKg3` in `src/ui/formatKg.js`, for example `4.220 kg`) in a font of at least 56. When there is no live weight, show `- kg`. In `LOCKED`, show the **locked** weight, a lock symbol and the word "Locked".

**U2 One message per state.** Under the weight, show exactly this text for the state, with an icon or symbol. Never use colour alone to show a state.

| State | Message |
| --- | --- |
| `DISCONNECTED` | Scale not connected. |
| `WAIT_INFO` | Checking the scale... |
| `NEEDS_ZERO` | Take everything off the hook, then press Zero. |
| `IDLE` | Hang the bag on the hook. |
| `MEASURING` | Hold still... |
| `LOCKED` | Locked. Add it to the pickup. |
| `OVERLOAD` | Too heavy. Split it into two weighings. |
| `SIGNAL_LOST` | Scale signal lost. Keep the phone close to the scale. |
| `WRONG_SCALE` | This is not your scale. |
| `FAULT` | The scale has a fault. Use a spare scale or type the weight. |

**U3 Add to pickup.** The "Add to pickup" button works only in `LOCKED`, and only once per lock id. It adds a line `{ item, grams, source: 'scale', lockId, scaleSerial }`. After adding, the button says "Added" until the next lock.

**U4 Warnings.** Show a short notice for `LOW_BATTERY`, `BATTERY_CRITICAL`, `CALIBRATION_DUE`, `OLD_FIRMWARE`, `HOLD_MODE` ("Release HOLD on the scale") and `UNIT_LB`.

**U5 Commands.** After every `connected` event, send GET_INFO. When `UNIT_LB` appears, send SET_UNIT kg once per connection. In `NEEDS_ZERO`, show a **Zero** button that sends TARE. Track every command with `AckTracker`; resend or give up as `tick()` says. On `fail`, show "The scale is not answering." Keep a small "Details" list of the last 5 commands and results (for your recording). The Replay transport cannot take commands (`transport.canWrite` is false); do not send to it.

**U6 Ticks.** While connected, send `{ kind: 'tick' }` to the pipeline every 250 ms, and call `AckTracker.tick()` at the same time.

**U7 Reconnect.** When the link drops without the agent asking, count it as n = 1 and wait `reconnectDelayMs(n)` before trying to connect. Each failed attempt adds 1 to n. So the waits are 1 s after the drop, then 2 s, 4 s, 8 s and 8 s after failed attempts 1 to 4. When `reconnectDelayMs` returns null (after the fifth failed attempt), stop and show a **Reconnect** button. Show "Trying again in N s" while waiting. A successful connection sets n back to 0. Leaving the Weigh screen is not a failure: disconnect quietly and do not reconnect.

**U8 Background.** When the app goes to the background (`AppState` becomes `background`), disconnect. When it becomes `active` again, connect at once (no waiting).

**U9 Typed weight.** A "Type the weight instead" link opens a small form: grams (a whole number from 1 to 30,000) and a reason from this list: "Scale not charged", "Scale broken", "Item too big for the hook", "No Bluetooth signal". The line gets `source: 'manual'` and the reason. Typed lines show a "Typed" badge, and the Weigh screen shows "Typed lines today: N".

**U10 Wrong scale.** In `WRONG_SCALE`, show both serial numbers ("This scale is H30K0533. Your scale is H30K0417."), no Add button, and a **Disconnect** button. Typing a weight (U9) is still allowed.

**U11 Accessibility.** Touch targets at least 48 x 48. Every icon-only control has an `accessibilityLabel`. When a new lock happens, announce it with `AccessibilityInfo.announceForAccessibility('Locked 4.220 kg')`.
