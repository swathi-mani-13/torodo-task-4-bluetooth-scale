# Tolmaap H30 hanging scale - Bluetooth protocol v1.3

Tolmaap Instruments (fictional), Rajkot. Summary for app developers, prepared by Taraazu's app team from the vendor's notes. Firmware 1.3 and later.

Everything in this document is invented for a Torodo practice task. There is no real Tolmaap scale; you never need real hardware. The kit's Simulator transport behaves like this document says.

---

## 1. The scale

- Capacity 30 kg. Display division 10 g (the reading moves in steps of 10 g).
- A hook at the bottom. The agent hangs the bag on the hook and holds the scale up by its ring.
- Keys on the scale: **ON/OFF**, **TARE** (zero the display), **UNIT** (kg or lb), **HOLD** (freeze the display).
- A Bluetooth Low Energy module. The scale advertises the name `TOLMAAP-H30-` plus the last four digits of its serial number.
- Every scale has an 8-character serial number printed on its back, for example `H30K0417`. Taraazu gives each agent one scale.

## 2. Bluetooth link

| Item | Value |
| --- | --- |
| Service UUID | `7a1e0001-5c3d-4b2a-9f00-746f6c6d6170` |
| Notify characteristic (scale to phone) | `7a1e0002-5c3d-4b2a-9f00-746f6c6d6170` |
| Write characteristic (phone to scale) | `7a1e0003-5c3d-4b2a-9f00-746f6c6d6170`, write without response |

The scale's Bluetooth module is a **serial bridge**. The scale's processor writes a stream of bytes to it, and the bridge forwards the bytes to the phone in **notifications of 1 to 20 bytes**. The bridge does not know where a frame starts or ends:

- one notification can hold a whole frame,
- a frame can be split over two or three notifications,
- one notification can hold the end of one frame and the start of the next,
- after power-up or a bad radio moment there can be stray bytes that belong to no frame.

Bytes always arrive **in order**. Your app must put the stream back together (section 5 of `weighing_rules.md`, rules P1 to P6).

## 3. Frame layout

Every frame, in both directions, has this layout:

| Byte | Name | Meaning |
| --- | --- | --- |
| 0 | SYNC | Always `0xA5` |
| 1 | LEN | Number of payload bytes, 0 to 32 |
| 2 | TYPE | What kind of frame (section 6) |
| 3 | SEQ | Sequence number 0 to 255 (section 6.6) |
| 4 to 3+LEN | PAYLOAD | LEN bytes |
| 4+LEN | CRC | CRC-8 of bytes 1 to 3+LEN (LEN, TYPE, SEQ and PAYLOAD; **not** SYNC) |

A frame is always LEN + 5 bytes long. All numbers with more than one byte are **little-endian** (lowest byte first).

## 4. CRC-8

The CRC is **CRC-8/SMBUS**:

- polynomial `0x07` (x^8 + x^2 + x + 1), start value `0x00`,
- bits are processed most significant bit first (no reflection), no final XOR.

In words: start with `crc = 0`. For each byte: `crc = crc XOR byte`, then 8 times: if the top bit (`0x80`) of `crc` is set, `crc = (crc << 1) XOR 0x07`, otherwise `crc = crc << 1`; keep only the lowest 8 bits each time.

Check value: the CRC of the 9 ASCII characters `123456789` is `0xF4`. If your function does not give `0xF4`, it is wrong.

## 5. Worked example

A weight frame for 4,220 g, stable, sequence number 23 (`0x17`):

```
A5 06 01 17 7C 10 00 00 01 0A EB
|  |  |  |  |---------| |  |  CRC = crc8(06 01 17 7C 10 00 00 01 0A) = 0xEB
|  |  |  |  value       |  division = 10 g
|  |  |  SEQ = 23        flags = 0x01 (stable)
|  |  TYPE = 0x01 (WEIGHT)
|  LEN = 6
SYNC
```

The value bytes `7C 10 00 00` are little-endian: `0x0000107C` = 4,220.

More examples (all checked):

| Frame (hex) | What it is |
| --- | --- |
| `A5 06 01 18 D8 FF FF FF 01 0A 90` | WEIGHT, -40 g (signed: `0xFFFFFFD8`), stable |
| `A5 06 01 30 9E 03 00 00 09 02 AE` | WEIGHT, 926 hundredths of a pound, stable + pound mode, division 2 |
| `A5 06 01 31 FF FF FF 7F 02 0A D4` | WEIGHT, overload (value has no meaning) |
| `A5 03 02 40 0E B8 0D CC` | BATTERY, 14 %, 3,512 mV |
| `A5 0E 03 05 48 33 30 4B 30 34 31 37 01 03 1E 00 0A 30 4C` | INFO, serial `H30K0417`, firmware 1.3, 30 kg, 10 g, model `0x30` |
| `A5 02 04 07 81 00 29` | ACK for command `0x81` (TARE) with SEQ 7, status OK |
| `A5 01 05 42 10 D7` | EVENT `0x10` (sensor fault) |
| `A5 00 81 07 B6` | TARE command from the phone, SEQ 7 |

## 6. Frames from the scale

### 6.1 WEIGHT (`0x01`), LEN 6, five times a second

| Payload byte | Meaning |
| --- | --- |
| 0 to 3 | value, **signed** 32-bit little-endian. In kg mode: grams. In lb mode: hundredths of a pound. |
| 4 | flags (below) |
| 5 | division: the step of the display, in the same unit as the value (10 = 10 g in kg mode; 2 = 0.02 lb in lb mode) |

| Flag bit | Mask | Name | Meaning |
| --- | --- | --- | --- |
| 0 | `0x01` | STABLE | The scale thinks the reading has settled (see the firmware notes) |
| 1 | `0x02` | OVERLOAD | More than capacity. The value has no meaning; ignore it. |
| 2 | `0x04` | TARE | The display has been zeroed with a tare; the value is net weight |
| 3 | `0x08` | UNIT_LB | The scale is in pound mode |
| 4 | `0x10` | LOW_BATTERY | Battery is low (also see BATTERY frames) |
| 5 | `0x20` | HOLD | HOLD key pressed: the display is frozen; the value is an old reading |
| 6, 7 | | reserved | Can be 0 or 1. Ignore them. |

### 6.2 BATTERY (`0x02`), LEN 3, every 10 seconds

| Payload byte | Meaning |
| --- | --- |
| 0 | charge in percent, 0 to 100 |
| 1 to 2 | battery voltage in millivolts, unsigned 16-bit little-endian |

### 6.3 INFO (`0x03`), LEN 14, as the answer to GET_INFO

| Payload byte | Meaning |
| --- | --- |
| 0 to 7 | serial number, 8 ASCII characters |
| 8 | firmware major version |
| 9 | firmware minor version (firmware `1.10` is major 1, minor 10, and is **newer** than 1.3) |
| 10 to 11 | capacity in kg, unsigned 16-bit little-endian |
| 12 | division in grams |
| 13 | model code (`0x30` for the H30) |

### 6.4 ACK (`0x04`), LEN 2, the answer to TARE and SET_UNIT

| Payload byte | Meaning |
| --- | --- |
| 0 | the command it answers (`0x81` or `0x82`) |
| 1 | status: 0 OK, 1 BUSY, 2 REFUSED |

The ACK frame's SEQ is **the SEQ of the command it answers**, not the scale's own counter.

### 6.5 EVENT (`0x05`), LEN 1

| Code | Meaning |
| --- | --- |
| `0x10` | SENSOR_FAULT: the load cell is damaged. Readings cannot be trusted until the scale is repaired. |
| `0x11` | CALIBRATION_DUE: the yearly calibration date has passed. Readings are still usable. |

Other codes may appear in later firmware. Ignore them.

### 6.6 Sequence numbers

The scale has one counter for every frame it sends **except ACK**. It goes up by one for each frame and wraps from 255 to 0. It starts at a random number after every connection.

- If a SEQ is missing, frames were lost on the radio.
- Firmware 1.3 sometimes sends the **same frame twice** (same SEQ, same bytes) when its Bluetooth module is busy. The second copy must be ignored.

## 7. Commands from the phone

Same frame layout. The phone chooses the SEQ (any number 0 to 255; a counter is fine).

| Command | TYPE | LEN | Payload | Answer |
| --- | --- | --- | --- | --- |
| TARE | `0x81` | 0 | none | ACK, then the display reads zero |
| SET_UNIT | `0x82` | 1 | 0 = kg, 1 = lb | ACK |
| GET_INFO | `0x83` | 0 | none | an INFO frame (no ACK) |

The scale answers within about 100 ms. If the radio is bad, a command or its answer can be lost. The scale ignores a command whose CRC is wrong.

## 8. Firmware notes from the vendor

- **1.2** (some spare scales): the STABLE flag is set too early, while the reading is still moving. The vendor recommends that apps wait longer before trusting it.
- **1.3**: first version with this document. Duplicate frames can happen (section 6.6).
- **1.4 and 1.10**: may send extra frame types (for example `0x06`, temperature). Apps written for v1.3 must ignore frame types they do not know, and must not crash.
- Zero tracking: an empty scale shows exactly 0 unless the hook is carrying something (a sling, a cloth bag) or the load cell has drifted (cold mornings).
