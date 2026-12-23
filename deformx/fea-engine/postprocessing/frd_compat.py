"""
Project-local FRD compatibility adapter for PyCalculiX 1.1.4 + CalculiX 2.23.

CalculiX 2.23 writes an 'ERROR' nodal result block (Zienkiewicz-Zhu stress error
estimator) in .frd files. PyCalculiX 1.1.4 only maps {'DISP', 'STRESS',
'TOSTRAIN', 'FORC'} in ResultsFile.__modearr_nresults and raises KeyError('ERROR').

This module provides a safe, in-memory runtime adapter (without modifying
installed site-packages) that:
1. Preserves raw .frd files untouched on disk.
2. Logs any unsupported FRD block names instead of silently failing.
3. Skips unsupported blocks cleanly until the block-end marker (' -3'),
   while preserving all supported DISP, STRESS, TOSTRAIN, and FORC data.
"""

from __future__ import annotations

import logging
from typing import List

logger = logging.getLogger("deformx.fea.frd_compat")

_SUPPORTED_MODES = {
    "DISP": "displ",
    "STRESS": "stress",
    "TOSTRAIN": "strain",
    "FORC": "force",
}

_PATCHED = False
_UNSUPPORTED_BLOCKS_SEEN: List[str] = []


def get_logged_unsupported_blocks() -> List[str]:
    """Return a copy of unsupported FRD block names encountered."""
    return list(_UNSUPPORTED_BLOCKS_SEEN)


def clear_logged_unsupported_blocks() -> None:
    _UNSUPPORTED_BLOCKS_SEEN.clear()


def apply_pycalculix_frd_adapter() -> None:
    """Apply in-memory FRD compatibility adapter to pycalculix.results_file.ResultsFile."""
    global _PATCHED
    if _PATCHED:
        return

    from pycalculix.results_file import ResultsFile

    orig_modearr = ResultsFile._ResultsFile__modearr_nresults

    def _safe_modearr_nresults(self: ResultsFile, infile) -> list:
        try:
            return orig_modearr(self, infile)
        except KeyError as exc:
            block_name = str(exc.args[0]) if exc.args else "UNKNOWN"
            _UNSUPPORTED_BLOCKS_SEEN.append(block_name)
            logger.info("Skipping unsupported CalculiX FRD block '%s'", block_name)
            return ["", None, "", 0.0]

    ResultsFile._ResultsFile__modearr_nresults = _safe_modearr_nresults
    _PATCHED = True
