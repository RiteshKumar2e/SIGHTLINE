"""Temporal guard: advice may fall at once but rises slowly, and never rises on weak evidence."""
from __future__ import annotations

from dataclasses import dataclass

from app.safety_engine.engine import SafetyInputs, SafetyResult
from app.safety_engine.stopping import max_speed_for_distance


@dataclass
class GuardOutput:
    speed: float            # m/s
    is_fallback: bool
    note: str


class TemporalGuard:
    """Holds the last verified sight distance as a credit and spends it while blind.

    * valid frame, lower advice  -> follow immediately
    * valid frame, higher advice -> rise at `rise_rate` after `confirm` consecutive valid frames
    * invalid frame              -> min(previous advice, fallback, speed for the remaining credit,
                                       speed implied by the rejected estimate)
    The last term matters: evidence too weak to trust may still argue for going slower.
    """

    def __init__(self, fallback: float, rise_rate: float = 1.0, confirm: int = 3):
        self.fallback, self.rise_rate, self.confirm = fallback, rise_rate, confirm
        self.speed: float | None = None
        self.credit: float | None = None
        self.run = 0

    def update(self, r: SafetyResult, x: SafetyInputs, dt: float, v: float | None,
               rejected: float | None = None) -> GuardOutput:
        dt = max(dt, 0.0)
        if r.valid and r.speed is not None:
            self.run += 1
            self.credit = r.d_lower
            if self.speed is None or r.speed <= self.speed:
                self.speed = r.speed
                return GuardOutput(self.speed, False, "")
            if self.run < self.confirm:
                return GuardOutput(self.speed, False, "Higher advice is waiting for confirmation.")
            self.speed = min(r.speed, self.speed + self.rise_rate * dt)
            held = self.speed < r.speed - 0.1
            return GuardOutput(self.speed, False, "Advice is rising gradually." if held else "")

        self.run = 0
        limits = [self.fallback]
        if rejected is not None:
            limits.append(rejected)
        if self.speed is not None:
            limits.append(self.speed)
        if self.credit is not None:
            # with no speed reading, assume travel at the last advised speed
            travelled = (v if v is not None else (self.speed or self.fallback)) * dt
            self.credit = max(0.0, self.credit - travelled)
            limits.append(max_speed_for_distance(self.credit, x.reaction_time, x.friction, x.grade, x.margin_m))
        self.speed = min(limits)
        return GuardOutput(self.speed, True, "Conservative fallback. This is a precaution, not an estimate.")
