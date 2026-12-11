# Product requirements

## Problem

On rural roads a posted limit does not follow what a driver can see. Fog, darkness, bends and vegetation shorten the
visible road, and the safe speed with it. Press reports on the 2023 figures of the Ministry of Road Transport and
Highways put about 68 % of road deaths in rural areas, and about 68 % in accidents recorded as over-speeding. The original
report still has to be checked before these numbers are quoted in a submission.

## Users

| User | Needs |
|---|---|
| Road safety auditor or district engineer | Find and document places where sight is short for the travelled speed |
| Researcher | Repeatable measurement, raw data, declared assumptions |
| Driver | Later, and only if the safety case can be made |

## Requirements

| No. | Requirement | Status |
|---|---|---|
| R1 | Speed advice from camera, with reason and state | VERIFIED |
| R2 | No number when evidence is missing | VERIFIED |
| R3 | Live on laptop and phone, processor only | VERIFIED on a laptop, phone only emulated |
| R4 | Delay from capture to result under 1 s (median) | VERIFIED. P95 is above 1 s |
| R5 | Bound holds for 90 % of unseen frames | **FAILED**, 71.9 % |
| R6 | Works on Indian rural roads | NOT TESTED with reference data |
| R7 | History and reports | IMPLEMENTED, Turso itself BLOCKED until credentials exist |
| R8 | Private by default | VERIFIED |
| R9 | Usable from 360 to 1920 pixels | VERIFIED |

## Not planned

Control of a vehicle, enforcement, identification of people or vehicles, and any statement that a road is safe.
