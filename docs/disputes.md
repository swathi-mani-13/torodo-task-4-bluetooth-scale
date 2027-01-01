# Disputed receipts from the scale pilot (October and November 2026)

Taraazu Dry Waste Co-operative (fictional), Surat. Prepared by the field supervisors for the app team, 3 Dec 2026.

During the pilot, 6 agents used the **old pilot app** with Tolmaap H30 scales (fictional). The old app saved **every** weight it locked as a separate line on the receipt, and agents were told not to edit lines. The receipts below were questioned. For each one, the technician's Bluetooth log of that weighing is in `data/sessions/`.

Payments in the pilot were made by UPI, so there is no rounding to whole rupees. A line is paid as `grams x rate / 1000`, rounded half up to whole paise (see `src/data/rates.js`).

| Dispute | Receipt | Date | Agent | Ward | Item | Session | Lines on the old receipt (grams) | Total paid | Raised by |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| D1 | TZ-R-26-003871 | 2026-11-18 | AG-0417 | W07 | Newspaper (NP) | S19 | 2,340 + 65,496 | Rs 949.70 | Audit team |
| D2 | TZ-R-26-003902 | 2026-11-19 | AG-0388 | W03 | Cardboard (CB) | S20 | 3,100 + 5,420 | Rs 79.67 | Audit team |
| D3 | TZ-R-26-003915 | 2026-11-19 | AG-0129 | W15 | Newspaper (NP) | S21 | 926 | Rs 12.96 | Household |
| D4 | TZ-R-26-003944 | 2026-11-20 | AG-0502 | W11 | Aluminium cans (ALU) | S22 | 1,250 + 17,644 + 1,250 | Rs 1,913.68 | Audit team |
| D5 | TZ-R-26-003960 | 2026-11-21 | AG-0611 | W18 | PET bottles (PET) | S23 | 4,120 + 4,340 | Rs 139.59 | Audit team |
| D6 | TZ-R-26-003987 | 2026-11-22 | AG-0274 | W05 | Newspaper (NP) | S24 | 2,640 + 2,590 | Rs 73.22 | Household |

## What was said

- **D1** (Audit team, session S19): A household in ward W07 was paid for 67.8 kg of newspaper. The agent says it was one small bag.
- **D2** (Audit team, session S20): Two cardboard lines on one receipt. The household says they gave one bundle and one extra carton.
- **D3** (Household, session S21): The household weighed the newspaper at home: a little over 4 kg. The receipt says under 1 kg.
- **D4** (Audit team, session S22): Three aluminium lines on one receipt, one of them very large. The household gave one bag of cans.
- **D5** (Audit team, session S23): Two PET lines for one bag of bottles. The scale was a spare from the store room.
- **D6** (Household, session S24): The agent weighed the same newspaper bag twice because the household asked him to check. Both weighings were paid.

## What the supervisors need from you

For each dispute, in `results/DISPUTES.md`:

1. Run the **old code** (the starter, before your changes) on the session and confirm it gives the same lines as the table. Your first commit is the old code, so you can always go back to it.
2. Run **your finished code** on the same session. Write the weights your app would have locked, and the final state and warnings.
3. Name the cause in the old code in one or two sentences, and the rule (P, W or U number) that stops it now.
4. Work out what should have been paid and the difference (old minus correct), in rupees and paise. If your app would not have locked any weight, say what the agent should have done instead.

Write it so a supervisor who does not code can follow it. Do not include any household's name, phone number or address; use only the receipt number.
