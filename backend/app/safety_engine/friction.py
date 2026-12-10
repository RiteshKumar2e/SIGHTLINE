"""Tyre-road friction scenarios.

Friction is NOT inferred from the image. The user declares a scenario; the interface
shows it as an assumption.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

# IRC 66-1976, Table 1: design coefficient of longitudinal friction by speed (km/h).
# IRC 73-2023, clause 5.3.4, keeps the same range (0.40 at 20 km/h to 0.35 at 100 km/h).
IRC66_SPEED = np.array([20, 25, 30, 40, 50, 60, 65, 80, 100], float)
IRC66_MU = np.array([0.40, 0.40, 0.40, 0.38, 0.37, 0.36, 0.36, 0.35, 0.35], float)


@dataclass(frozen=True)
class FrictionScenario:
    key: str
    label: str
    mu: float | None  # None: speed-dependent IRC 66 table
    source: str

    def mu_at(self, v_ms: float) -> float:
        if self.mu is not None:
            return self.mu
        return float(np.interp(v_ms * 3.6, IRC66_SPEED, IRC66_MU))


SCENARIOS: dict[str, FrictionScenario] = {
    s.key: s
    for s in (
        FrictionScenario("irc66", "IRC design values (0.40 to 0.35)", None, "IRC 66-1976 Table 1, range kept in IRC 73-2023"),
        FrictionScenario("wet_worn", "Wet or worn surface (0.25)", 0.25,
                         "Engineering assumption, below the IRC design values"),
        FrictionScenario("loose", "Loose gravel, mud or silt (0.20)", 0.20,
                         "Engineering assumption, below the IRC design values"),
    )
}


def resolve(key: str, custom_mu: float | None = None) -> FrictionScenario:
    if key == "custom":
        if custom_mu is None or not 0.05 <= custom_mu <= 0.9:
            raise ValueError("custom friction must be between 0.05 and 0.9")
        return FrictionScenario("custom", f"User-entered value ({custom_mu:.2f})", custom_mu, "Entered by the user")
    if key not in SCENARIOS:
        raise ValueError(f"unknown friction scenario '{key}'")
    return SCENARIOS[key]
