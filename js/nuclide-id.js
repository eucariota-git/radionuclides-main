/**
 * nuclide-id.js — Canonical radionuclide identifier handling
 *
 * Shared by the curated DB and the ICRP 107 extended loader so URL aliases do
 * not select a different data source. Examples: 177Lu/Lu177 -> Lu-177,
 * 99mTc/Tc99m -> Tc-99m.
 */

'use strict';

const NUCLIDE_ID = (() => {
  function titleElement(symbol) {
    return symbol.slice(0, 1).toUpperCase() + symbol.slice(1).toLowerCase();
  }

  function normalize(name) {
    if (!name) return '';
    const clean = String(name).trim().replace(/\s+/g, '');

    // Already normalized (e.g. Lu-177, Tc-99m).
    const normalized = clean.match(/^([A-Za-z]{1,2})-(\d+[A-Za-z]?)$/);
    if (normalized) return `${titleElement(normalized[1])}-${normalized[2].toLowerCase()}`;

    // Element first without dash: Lu177, Tc99m.
    const elementFirst = clean.match(/^([A-Za-z]{1,2})(\d+[A-Za-z]?)$/);
    if (elementFirst) return `${titleElement(elementFirst[1])}-${elementFirst[2].toLowerCase()}`;

    // Mass first: 177Lu, 99mTc, 86mY. A lowercase m/n right after the mass,
    // followed by an uppercase element symbol, is the isomer letter: «86mY» is
    // Y-86m (it was read as the element «My», audit 2026-12-15, finding 1).
    // Three letters are always isomer letter + two-letter symbol (no element
    // symbol has three letters), in any capitalisation: «99mtc», «99MTC» →
    // Tc-99m (verification of v1.25.0). Two upper-case letters («86MY») stay
    // ambiguous and are read as a symbol.
    const massFirst = clean.match(/^(\d+)([A-Za-z]+)$/);
    if (massFirst) {
      let mass = massFirst[1];
      let suffix = massFirst[2];
      const isomerCased = /^[mn][A-Z][a-z]?$/.test(suffix);
      if (isomerCased || /^[mn][a-z]{2}$/i.test(suffix)) {
        mass += suffix[0].toLowerCase();
        suffix = suffix.slice(1);
      }
      return `${titleElement(suffix)}-${mass}`;
    }

    return clean;
  }

  return { normalize };
})();
