from dataclasses import dataclass
from decimal import Decimal
from typing import Protocol, runtime_checkable


@dataclass(frozen=True)
class Holding:
    symbol: str
    quantity: Decimal
    market_value: Decimal
    currency: str


@runtime_checkable
class ValuationPort(Protocol):
    """Port for valuation operations."""

    def get_holdings(self, household_ref: str) -> tuple[Holding, ...]: ...
