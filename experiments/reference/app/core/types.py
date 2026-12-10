"""Shared result types. Every reported number carries where it came from."""
from __future__ import annotations

import math
from enum import Enum

from pydantic import BaseModel, model_validator


class Provenance(str, Enum):
    MEASURED = "measured"        # a real sensor log supplied with the video
    ESTIMATED = "estimated"      # inferred from pixels
    ASSUMED = "assumed"          # engineering assumption or configured value
    SIMULATED = "simulated"      # hypothetical value typed by the user
    DERIVED = "derived"          # computed from the other values
    UNAVAILABLE = "unavailable"


class Quantity(BaseModel):
    """A number with unit, optional conservative bounds and provenance.

    `value is None` means unknown. Unknown is never encoded as zero.
    """

    value: float | None = None
    unit: str
    lower: float | None = None
    upper: float | None = None
    provenance: Provenance
    note: str = ""

    @model_validator(mode="after")
    def _no_silent_invalids(self):
        for f in ("value", "lower", "upper"):
            x = getattr(self, f)
            if x is not None and not math.isfinite(x):
                setattr(self, f, None)
        if self.value is None and self.lower is None and self.upper is None:
            self.provenance = Provenance.UNAVAILABLE
        elif self.provenance is Provenance.UNAVAILABLE:
            raise ValueError("a quantity with a value needs a provenance")
        return self


class RiskState(str, Enum):
    LOW = "low"
    MODERATE = "moderate"
    HIGH = "high"
    CRITICAL = "critical"
    INSUFFICIENT = "insufficient"
