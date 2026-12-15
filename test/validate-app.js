/**
 * Application integration/structure regressions.
 *
 * These checks cover wiring that the numerical suites cannot see: HTML call
 * sites, URL aliases, report formatting and module precedence.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

let passed = 0;
let failed = 0;

function check(name, condition, detail = '') {
  if (condition) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function main() {
  console.log('=== APPLICATION INTEGRATION / STRUCTURE VALIDATION ===\n');

  const doseHtml = read('dose.html');
  const decayHtml = read('decay.html');
  const aboutHtml = read('about.html');
  const effluentHtml = read('effluent.html');
  const caregiverHtml = read('caregiver.html');
  const reportJs = read('js/report.js');
  const icrpLoaderJs = read('js/icrp107-loader.js');

  console.log('Test 1: operational-quantity wiring');
  check('dose table H\'(0.07) uses sp007',
    /const Hdot_Ext\s*=\s*CALC\.doseRate\([^\n]+ap, sp007\)/.test(doseHtml));
  check('dose chart H\'(0.07) uses sp007',
    /const rateExt\s*=\s*d => CALC\.doseRate\([^\n]+ap, sp007\)/.test(doseHtml) &&
    /const doseExt\s*=\s*distances\.map\(d => \(\{ x: d, y: rateExt\(d\) \}\)\)/.test(doseHtml));
  console.log();

  console.log('Test 2: shared nuclide-ID normalization and curated lookup');
  const ctx = vm.createContext({
    console,
    fetch: async () => { throw new Error('offline test'); },
    NUCLIDE_DATA: require(path.join(ROOT, 'data/nuclides.json')),
  });
  vm.runInContext(read('js/nuclide-id.js') + ';this.__NUCLIDE_ID = NUCLIDE_ID;', ctx);
  ctx.NUCLIDE_ID = ctx.__NUCLIDE_ID;
  vm.runInContext(read('js/db.js') + ';this.__DB = DB;', ctx);
  const db = ctx.__DB;
  await db.load();

  const aliases = {
    '177Lu': 'Lu-177', Lu177: 'Lu-177', ' lu-177 ': 'Lu-177',
    '99mTc': 'Tc-99m', Tc99m: 'Tc-99m', '90Y': 'Y-90', Y90: 'Y-90',
    '18F': 'F-18', '131I': 'I-131',
  };
  for (const [alias, expected] of Object.entries(aliases)) {
    check(`${alias} resolves to curated ${expected}`, db.getById(alias)?.id === expected);
  }
  const masses = db.getAll().map(n => n.A);
  check('curated database is presented in nondecreasing mass-number order',
    masses.every((mass, i) => i === 0 || mass >= masses[i - 1]));
  check('ICRP107 delegates normalization to the shared helper',
    /return NUCLIDE_ID\.normalize\(name\)/.test(icrpLoaderJs));
  check('Y-90 validation status precedes generic _icrp107 status',
    reportJs.indexOf("if (n.id === 'Y-90')") < reportJs.indexOf('if (n._icrp107)'));
  console.log();

  console.log('Test 3: threshold-safe report formatting');
  const utilsCtx = vm.createContext({ document: { createElement: () => ({}) } });
  vm.runInContext(read('js/utils.js') + ';this.__UTILS = UTILS;', utilsCtx);
  check('fmtRatio preserves 1.04 above threshold', utilsCtx.__UTILS.fmtRatio(1.04) === '1.04');
  check('fmtRatio preserves 0.999 below threshold', utilsCtx.__UTILS.fmtRatio(0.999) === '0.999');
  const ratioCalls = decayHtml.match(/UTILS\.fmtRatio\((?:specA0|specAt) \/ clearLevel\)/g) || [];
  check('both printable clearance ratios use fmtRatio', ratioCalls.length === 2,
    `found ${ratioCalls.length}`);
  check('clearance time remains formatted as a time',
    /Time to reach the Table A1 concentration level[^\n]+UTILS\.fmtTrace\(t_clear_h, 4\)/.test(decayHtml));
  console.log();

  const noComments = src => src.replace(/^\s*\/\/.*$/gm, '');
  console.log('Test 4: input-state and validation wiring');
  // One optional field since the presentation review of 2026-10-15 (the Yes/No
  // selector duplicated it): empty = no patient attenuation, no default value.
  check('patient transmission is one optional field with no default value',
    /id="patientTx"[^>]+value=""/.test(doseHtml) && !/id="patientAtten"/.test(doseHtml) &&
    /const parsed = UTILS\.parseNumber\(txInput\.value\);\s*const patientAttenEnabled = parsed !== null;/.test(doseHtml));
  check('patient transmission is exactly 1 when attenuation is No',
    /const patientTx = patientAttenEnabled \? parsed \/ 100 : 1/.test(doseHtml));
  check('shield thickness no longer coerces NaN to zero',
    !/parseFloat\(document\.getElementById\('shieldThickness'\)\.value\) \|\| 0/.test(doseHtml));
  check('target date without reference date is rejected',
    /if \(target && !ref\)/.test(decayHtml));
  check('an entered vial weight must be positive',
    /vialWeightText !== '' && \(!Number\.isFinite\(vialWeightRaw\) \|\| vialWeightRaw <= 0\)/.test(decayHtml));
  check('both calculators surface DB initialization failures',
    (doseHtml.match(/UI\.showFatalError/g) || []).length === 1 &&
    (decayHtml.match(/UI\.showFatalError/g) || []).length === 1);
  console.log();

  console.log('Test 5: database integrity and fallback behavior');
  const jsonData = require(path.join(ROOT, 'data/nuclides.json'));
  const y90 = jsonData.nuclides.find(n => n.id === 'Y-90');
  check('Y-90 photon dose-rate constants are null, not numeric zero',
    y90.gamma_Kair === null && y90.gamma_H10 === null && y90.gamma_H007 === null);
  const embeddedCtx = vm.createContext({});
  vm.runInContext(read('data/nuclides-data.js') + ';this.__DATA = NUCLIDE_DATA;', embeddedCtx);
  check('nuclides.json and nuclides-data.js are deeply identical',
    JSON.stringify(jsonData) === JSON.stringify(embeddedCtx.__DATA));

  async function loadDbWith(embeddedData, fetchedData, fetchFails = false) {
    const quietConsole = { log() {}, warn() {}, error() {} };
    const globals = {
      console: quietConsole,
      fetch: async () => {
        if (fetchFails) throw new Error('offline');
        return { ok: true, json: async () => fetchedData };
      },
    };
    if (embeddedData !== undefined) globals.NUCLIDE_DATA = embeddedData;
    const dbCtx = vm.createContext(globals);
    vm.runInContext(read('js/nuclide-id.js') + ';this.NUCLIDE_ID = NUCLIDE_ID;', dbCtx);
    vm.runInContext(read('js/db.js') + ';this.__DB = DB;', dbCtx);
    return dbCtx.__DB.load();
  }

  const emptyFallback = await loadDbWith(jsonData, {});
  check('empty fetched JSON falls back to the embedded database', emptyFallback.length === 40);
  const partial = { ...jsonData, nuclides: jsonData.nuclides.slice(0, 1) };
  const partialFallback = await loadDbWith(jsonData, partial);
  check('valid-looking partial JSON falls back to the embedded database', partialFallback.length === 40);
  const offlineFallback = await loadDbWith(jsonData, null, true);
  check('offline fetch falls back to the embedded database', offlineFallback.length === 40);
  let invalidRejected = false;
  try {
    await loadDbWith({}, {});
  } catch (err) {
    invalidRejected = /No valid nuclide data source/.test(err.message);
  }
  check('two invalid data sources produce an explicit error', invalidRejected);
  console.log();

  console.log('Test 6: service-worker cache and offline behavior');
  const swJs = read('sw.js');
  const handlers = {};
  const scenario = { cached: null, navigationFallback: null, fetchResponse: null, fetchError: null, fetchCalls: 0,
    openedCaches: [], cacheKeys: [], deleted: [] };
  const swCtx = vm.createContext({
    URL,
    Response,
    self: {
      location: { origin: 'https://example.test' },
      clients: { claim: async () => {} },
      skipWaiting: async () => {},
      addEventListener: (type, handler) => { handlers[type] = handler; },
    },
    caches: {
      // Origin-wide lookup: must NOT be used by the SW (H-10) — it returns a
      // foreign response so that any use shows up in the checks below.
      match: async () => new Response('FOREIGN cache entry', { status: 200 }),
      // Per-cache lookup, query-sensitive like the real Cache API: a request URL
      // carrying a query string only matches when the SW passes ignoreSearch (H-04).
      open: async (name) => ({
        addAll: async () => {},
        match: async (request, opts) => {
          scenario.openedCaches.push(name);
          if (request === './index.html') return scenario.navigationFallback;
          const url = typeof request === 'string' ? request : request.url;
          if (url.includes('?') && !(opts && opts.ignoreSearch)) return undefined;
          return scenario.cached;
        },
      }),
      keys: async () => scenario.cacheKeys,
      delete: async (k) => { scenario.deleted.push(k); return true; },
    },
    fetch: async () => {
      scenario.fetchCalls++;
      if (scenario.fetchError) throw scenario.fetchError;
      return scenario.fetchResponse;
    },
  });
  vm.runInContext(swJs, swCtx);

  async function dispatchFetch(request) {
    let responsePromise;
    handlers.fetch({ request, respondWith: promise => { responsePromise = promise; } });
    return responsePromise;
  }

  scenario.cached = new Response('cached asset', { status: 200 });
  scenario.fetchCalls = 0;
  const cacheHit = await dispatchFetch({ method: 'GET', mode: 'same-origin', url: 'https://example.test/js/data.js' });
  check('a precached asset is returned without network revalidation',
    (await cacheHit.text()) === 'cached asset' && scenario.fetchCalls === 0);

  scenario.cached = null;
  scenario.fetchError = new Error('offline');
  const offlineData = await dispatchFetch({ method: 'GET', mode: 'cors', url: 'https://example.test/data/icrp107-index.json' });
  check('an uncached offline resource returns an explicit 503 response', offlineData.status === 503);

  scenario.navigationFallback = new Response('app shell', { status: 200 });
  const offlineNavigation = await dispatchFetch({ method: 'GET', mode: 'navigate', url: 'https://example.test/not-cached' });
  check('an uncached offline navigation returns the precached app shell',
    (await offlineNavigation.text()) === 'app shell');

  // Pages are linked with query parameters (Properties emits dose.html?id=Y-90);
  // offline they must reload as themselves, not as the app shell (H-04).
  scenario.cached = new Response('precached dose page', { status: 200 });
  scenario.fetchCalls = 0;
  const queryNavigation = await dispatchFetch({ method: 'GET', mode: 'navigate', url: 'https://example.test/dose.html?id=Y-90' });
  check('an offline navigation with a query string returns its own precached page',
    (await queryNavigation.text()) === 'precached dose page' && scenario.fetchCalls === 0);
  check('service worker matches the precache ignoring query strings',
    /ignoreSearch:\s*true/.test(swJs));
  // H-10: activation deletes only this app's old caches; lookups use only the current cache
  const swVersionNow = (swJs.match(/CACHE_VERSION = '([^']+)'/) || [])[1];
  scenario.cacheKeys = ['nm-planner-v1', 'nm-planner-v33', swVersionNow, 'otra-app-v1', 'workbox-precache'];
  scenario.deleted = [];
  let activatePromise;
  handlers.activate({ waitUntil: p => { activatePromise = p; } });
  await activatePromise;
  check("activation deletes only this app's old caches; other apps on the origin keep theirs (H-10)",
    scenario.deleted.sort().join() === 'nm-planner-v1,nm-planner-v33');
  check("fetch looks up only the current version's cache, never the whole origin (H-10)",
    scenario.openedCaches.length > 0 && scenario.openedCaches.every(n => n === swVersionNow));
  check('service worker no longer writes piecemeal runtime updates into the versioned cache',
    !/cache\.put\(/.test(swJs) && !/stale-while-revalidate/.test(swJs));
  console.log();

  console.log('Test 7: accessible tooltips and dynamic chart themes');
  const indexHtml = read('index.html');
  const styleCss = read('css/style.css');
  const uiJs = read('js/ui.js');
  const tooltipTags = [...`${indexHtml}\n${doseHtml}`.matchAll(/<[^>]+class="[^"]*has-tooltip[^"]*"[^>]*>/g)]
    .map(match => match[0]);
  check('every tooltip trigger is keyboard focusable',
    tooltipTags.length >= 8 && tooltipTags.every(tag => /tabindex="0"/.test(tag)));
  check('every tooltip trigger exposes an accessible name',
    tooltipTags.length >= 8 && tooltipTags.every(tag => /aria-label="[^"]+"/.test(tag)));
  check('properties distinguishes dose-rate provenance from regulatory sources',
    />&#915; source<\/th>/.test(indexHtml) && /clearance_a1_source/.test(indexHtml));
  check('dose exposes elemental iron with an explicit density',
    /<option value="Fe" data-num-label>Iron \(Fe\).*7\.874 g\/cm/.test(doseHtml));
  check('curve legends use line segments and event markers use circles',
    /pointStyle: 'line'/.test(decayHtml) && /pointStyle: 'circle'/.test(decayHtml) &&
    /usePointStyle: true/.test(decayHtml) && /pointStyle: 'line'/.test(doseHtml) &&
    /pointStyle: 'circle'/.test(doseHtml) && /usePointStyle: true/.test(doseHtml));
  check('all public footers use the shared estimation disclaimer',
    [indexHtml, decayHtml, doseHtml, effluentHtml, caregiverHtml, aboutHtml].every(html =>
      /For radiation protection estimation purposes\.\s*\n\s*Verify against primary sources for regulatory submissions\./.test(html)) &&
    !/Dose rate constants: Cornejo/.test(`${decayHtml}\n${doseHtml}`));
  check('all public footers identify the original author and keep third-party scope separate',
    [indexHtml, decayHtml, doseHtml, effluentHtml, caregiverHtml, aboutHtml].every(html =>
      /Application, code and data compilation: &copy; 2026 José Ramón Sendón del Río &middot; EUPL-1\.2 &middot; Third-party data: separate terms/.test(html)));
  check('overflow-table tooltips no longer open upward outside the scrollport',
    !/tooltip-up/.test(indexHtml) && !/\.has-tooltip\.tooltip-up/.test(styleCss));
  check('tooltips use dedicated stable color tokens',
    /--tooltip-bg:\s*#343a40/.test(styleCss) &&
    /background:\s*var\(--tooltip-bg\)/.test(styleCss) &&
    /color:\s*var\(--tooltip-text\)/.test(styleCss));
  check('theme toggle emits an application theme-change event',
    /new CustomEvent\('nm-theme-change'/.test(uiJs));
  check('shared chart theme reads the active CSS tokens',
    /function getChartTheme\(\)/.test(uiJs) && /token\('--green-700'\)/.test(uiJs));
  check('both charts subscribe to live theme changes',
    /addEventListener\('nm-theme-change', applyDistChartTheme\)/.test(doseHtml) &&
    /addEventListener\('nm-theme-change', applyDecayChartTheme\)/.test(decayHtml));
  check('chart datasets no longer hardcode the light-theme green',
    !/borderColor:\s*'#2d6a4f'/.test(doseHtml) && !/borderColor:\s*'#2d6a4f'/.test(decayHtml));

  function luminance(hex) {
    const rgb = hex.match(/[0-9a-f]{2}/gi).map(part => parseInt(part, 16) / 255)
      .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  }
  function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  }
  check('tooltip text/background contrast meets WCAG AA for normal text',
    contrast('ffffff', '343a40') >= 4.5);
  console.log();

  console.log('Test 8: inline application scripts parse');
  for (const [name, html] of [['index.html', indexHtml], ['decay.html', decayHtml], ['dose.html', doseHtml], ['effluent.html', effluentHtml], ['caregiver.html', caregiverHtml]]) {
    const inlineScripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)]
      .map(match => match[1]).filter(source => source.trim());
    let syntaxOk = true;
    try {
      for (const source of inlineScripts) new vm.Script(source, { filename: name });
    } catch (err) {
      syntaxOk = false;
      console.log(`    ${err.message}`);
    }
    check(`${name} inline scripts have valid JavaScript syntax`, syntaxOk);
  }
  console.log();

  console.log('Test 9: audit-sensitive documentation and notices');
  const developmentMd = read('docs/DEVELOPMENT.md');
  const acceptanceMd = read('docs/ACCEPTANCE_TEST.md');
  const readmeMd = read('README.md');
  const guideMd = read('docs/USER_GUIDE.md');
  const noticesMd = read('THIRD_PARTY_NOTICES.md');
  const iconPaths = [
    'assets/icons/favicon.svg',
    'assets/icons/icon-180.png',
    'assets/icons/icon-192.png',
    'assets/icons/icon-512.png',
  ];
  const swVersion = (swJs.match(/CACHE_VERSION = '([^']+)'/) || [])[1];
  const appBuild = (read('js/utils.js').match(/APP_BUILD = '([^']+)'/) || [])[1];
  check('service-worker cache version was bumped for this change',
    swVersion === 'nm-planner-v80');
  check('report build id (UTILS.APP_BUILD) matches the service-worker cache version',
    Boolean(appBuild) && appBuild === swVersion);
  check('icons exist only in their organized asset directory',
    iconPaths.every(rel => fs.existsSync(path.join(ROOT, rel))) &&
    ['favicon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png']
      .every(rel => !fs.existsSync(path.join(ROOT, rel))));
  check('all public pages reference the organized favicon and Apple Touch icon',
    [indexHtml, decayHtml, doseHtml, effluentHtml, caregiverHtml, aboutHtml].every(html =>
      /href="assets\/icons\/favicon\.svg"/.test(html) &&
      /href="assets\/icons\/icon-180\.png"/.test(html)));
  const manifest = JSON.parse(read('manifest.json'));
  check('manifest and service worker reference the organized icon assets',
    manifest.icons.every(icon => icon.src.startsWith('assets/icons/')) &&
    iconPaths.every(rel => swJs.includes(`./${rel}`)));
  check('development docs describe absolute tolerance and warned results',
    /absolute tolerance of 0\.1/.test(developmentMd) && /0 warned/.test(developmentMd) && !/< 5% deviation/.test(developmentMd));
  check('README no longer advertises removed custom uploads and lists current modules',
    !/user-uploaded nuclides/.test(readmeMd) && /about\.html/.test(readmeMd) &&
    /js\/report\.js/.test(readmeMd) && /js\/utils\.js/.test(readmeMd) && /test\//.test(readmeMd));
  {
    // Guide examples must be what the engine returns (copy audit 2026-10-03, T05)
    const ectx = vm.createContext({ console });
    for (const f of ['js/data.js', 'js/physics.js']) vm.runInContext(read(f), ectx);
    ectx.tc = require(path.join(ROOT, 'data/nuclides.json')).nuclides.find(n => n.id === 'Tc-99m');
    const ex = vm.runInContext(`({
      rate: CALC.doseRate(tc.gamma_H10, 0.1, 0.5, 0, 0.14, 'none', null),
      annual: 200 * CALC.cumulativeDose(tc.gamma_H10, 0.1, 0.5, 1 / 6, tc.half_life_s / 3600, 0, 0.14, 'none', null),
    })`, ectx);
    check('guide dose example is the engine result (8.7 uSv/h; 0.29 mSv/y) and carries no shielded figure or "Safe" verdict',
      Math.abs(ex.rate - 8.7) < 0.05 && Math.abs(ex.annual / 1000 - 0.29) < 0.005 &&
      [guideMd, aboutHtml].every(t => /≈ 8\.7 μSv\/h/.test(t) && /≈ 0\.29 mSv\/y/.test(t) &&
        !/~0\.9 μSv\/h/.test(t) && !/\(Safe\)/.test(t)),
      `rate ${ex.rate}, annual ${ex.annual}`);
  }
  check('guide and in-app copy both explain local ICRP data and PWA site-data reset',
    /bundled locally/.test(guideMd) && /site data/.test(guideMd) &&
    /bundled locally/.test(aboutHtml) && /site data/.test(aboutHtml));
  check('guide and in-app references include both current Spanish regulations',
    /BOE-A-2022-21682/.test(guideMd) && /BOE-A-2024-25205/.test(guideMd) &&
    /BOE-A-2022-21682/.test(aboutHtml) && /BOE-A-2024-25205/.test(aboutHtml));
  check('AI development tooling disclosure present in guide and in-app, outside the licence map',
    /Claude Code/.test(guideMd) && /Codex/.test(guideMd) &&
    /Claude Code/.test(aboutHtml) && /voluntary transparency notice/.test(aboutHtml) &&
    /Claude Code/.test(readmeMd) && /voluntary transparency notice/.test(readmeMd) &&
    !/Claude Code|Codex/.test(read('LICENSING.md')) && !/Claude Code|Codex/.test(noticesMd));
  check('@kurkle/color notice matches the distributed v0.3.2 banner',
    /@kurkle\/color v0\.3\.2/.test(noticesMd) && /Copyright \(c\) 2023 Jukka Kurkela/.test(noticesMd) &&
    /@kurkle\/color v0\.3\.2/.test(aboutHtml) && /Copyright \(c\) 2023 Jukka Kurkela/.test(aboutHtml) &&
    !/2018-2024 Jukka Kurkela/.test(`${noticesMd}\n${aboutHtml}`));
  check('acceptance sheet takes candidate identity from PACKAGE-INFO instead of hardcoding an app release',
    /copiar literalmente de `PACKAGE-INFO\.txt`/.test(acceptanceMd) &&
    /Aplicación: v_+/.test(acceptanceMd) && /Build: _+/.test(acceptanceMd) &&
    /Commit fuente completo: _+/.test(acceptanceMd) && /SHA-256 del ZIP: _+/.test(acceptanceMd) &&
    !/\*\*Versión de la aplicación:\*\*\s*v1\.2/.test(acceptanceMd));
  console.log();

  console.log('Test 10: scientific-message and traceability regressions (audit 2026-07-16)');
  check('no user-facing text claims infinite-medium build-up is conservative for finite barriers',
    ![doseHtml, aboutHtml, guideMd].some(text => /conservative for finite|slightly conservative/i.test(text)) &&
    /not universally conservative/.test(doseHtml));
  check('dose page derives the photon-less label from real decay modes and discloses sub-0.01% branches',
    /decay_modes: icrpN\.decay_modes/.test(doseHtml) &&
    /isPureBetaMinus/.test(doseHtml) &&
    /m\.branching >= 1e-4/.test(doseHtml) &&
    /minorModes/.test(doseHtml) &&
    !/is a pure &beta;|essentially a pure &beta;|Pure &beta;&#8315; emitter/.test(doseHtml));
  check('dose: a photon-less nuclide never implies that bremsstrahlung is the only external hazard (copy audit T01)',
    /Direct beta\/electron dose \(skin, extremities\) and bremsstrahlung are not calculated here/.test(doseHtml) &&
    /No photon dose estimate with the selected filter/.test(doseHtml) &&
    !/Any external hazard would come from bremsstrahlung/.test(doseHtml) &&
    !/No photon dose component/.test(doseHtml) &&
    /direct beta dose is excluded/.test(doseHtml));
  check('dose: the Archer fit is described by its real quantity, dose at 1 cm depth in tissue (copy audit T02)',
    /based on dose at 1 cm depth in tissue/.test(doseHtml) && !/fitted to H\*\(10\)/.test(doseHtml) &&
    !/fits to H\*\(10\)/.test(doseHtml));
  check('dose: one validity state feeds report and CSV; Y-90 and Archer never export "within range" (copy audit T03)',
    /function shieldingValidity\(r\)/.test(doseHtml) &&
    (doseHtml.match(/lastCalcResult\.validity = shieldingValidity\(lastCalcResult\)/g) || []).length === 2 &&
    /Experimental scenario with hypothetical container values \(no documented derivation or measurement\); validity not established; no regulatory assessment/.test(doseHtml) &&
    /Published fit; applicability range not checked by the app/.test(doseHtml) &&
    !/'within range'/.test(doseHtml) && !/its own published validity range/.test(doseHtml));
  {
    // The function itself, run on the three cases the audit named
    const src = doseHtml.match(/function shieldingValidity\(r\) \{[\s\S]*?\r?\n  \}/)[0];
    const f = new Function(src + '; return shieldingValidity;')();
    check('dose: shieldingValidity() returns the specific state for Y-90, Archer, warnings and unshielded',
      /^Experimental scenario with hypothetical container values/.test(f({ isY90: true, shieldWarnings: [] })) &&
      /^Published fit/.test(f({ method: 'archer', shieldWarnings: [] })) &&
      /^OUT OF TABULATED RANGE/.test(f({ method: 'narrow_beam_spectrum', shieldWarnings: ['x'] })) &&
      f({ method: 'unshielded' }) === 'No shielding' &&
      /^Within the tabulated/.test(f({ method: 'narrow_beam', shieldWarnings: [] })));
  }
  check('Y-90 report keeps its scenario snapshot and cites only scenario sources (no auto ICRU 57/Cornejo)',
    /containerName: container\.name/.test(doseHtml) &&
    /patientTx: patientTx,\s*\n\s*withDecay: withDecay/.test(doseHtml) &&
    /'Shielding', 'Shielding_method', 'Shielding_validity', 'Patient_transmission'/.test(doseHtml) &&
    !/ICRU Report 57/.test(reportJs) &&
    /if \(r\.isY90\) \{/.test(doseHtml));
  check('Y-90 report does not create an empty assumptions list item when no method text exists',
    /const notes = methodText \? \[methodText\] : \[\];/.test(doseHtml));
  check('dose: shielding out-of-range warnings are kept in the result and exported (audit 2026-10-03, H-07)',
    /shieldWarnings = msgs\.map/.test(doseHtml) && /shieldWarnings: shieldWarnings\.slice\(\)/.test(doseHtml) &&
    /'Model validity'/.test(doseHtml) && /'Shielding_validity'/.test(doseHtml));
  check('dose: the exported distance keeps the entered value and unit, never toFixed(2) metres (H-08)',
    !/d_m\.toFixed\(2\)/.test(doseHtml) && /\$\{UTILS\.num\(r\.distRaw\)\} \$\{r\.distUnit\}/.test(doseHtml) &&
    /'Distance_input', 'Distance_unit', 'Distance_m'/.test(doseHtml));
  check('dose CSV is rectangular and self-describing: versions, nuclide and activity on every row (H-09)',
    /'App_version', 'App_build', 'Database_version', 'Exported_UTC', 'Nuclide',/.test(doseHtml) &&
    /'Activity_input', 'Activity_unit', 'Activity_GBq'/.test(doseHtml));
  check('printed reports identify the application build',
    /<tr><td>Application<\/td>/.test(reportJs) && /APP_BUILD/.test(reportJs));
  {
    // Copy audit 2026-10-03, phase 2 (T16-T24, T34, T36)
    const src = decayHtml.match(/function targetState\(A0_MBq, Atgt_MBq\) \{[\s\S]*?\r?\n  \}/)[0];
    const ts = new Function(src + '; return targetState;')();
    check('decay: a target equal to A0 is "already reached", a higher one "cannot be reached"; never a 0 h time (T16)',
      ts(1000, 1000) === 'equal' && ts(1000, 2000) === 'above' && ts(1000, 100) === 'below' &&
      /Target already reached at t = 0/.test(decayHtml) && /Target exceeds A₀ and cannot be reached by decay/.test(decayHtml) &&
      !/no decay needed/.test(decayHtml) && (decayHtml.match(/targetState\(/g) || []).length === 3);
    check('decay: a single Table A1 level is not announced as clearance, and equality is "at or below" (T17)',
      !/Clearance reached|Below clearance|Above clearance|\? 'BELOW'/.test(decayHtml) &&
      /At or below the individual level/.test(decayHtml) && /AT OR BELOW/.test(decayHtml));
    check('decay: examples carry no unit, dates are labelled local, a manual elapsed time is recorded as such (T18)',
      !/e\.g\. 24 \(hours\)|e\.g\. 100 \(MBq\)/.test(decayHtml) && /Elapsed time entered manually; target date not used/.test(decayHtml) &&
      /'Elapsed_time_source'/.test(decayHtml) && /Fraction remaining \(%\)/.test(decayHtml));
    // T19 contract since the presentation review of 2026-10-15: live calculation,
    // and an invalid input hides the results (no stale snapshot can be exported).
    check('decay and dose recalculate live; an invalid input hides the results and the snapshot (T19)',
      /function onInputs\(fn/.test(uiJs) && /function inputErrors\(boxId\)/.test(uiJs) &&
      [decayHtml, doseHtml].every(h => /UI\.onInputs\(calculate, \{ exclude: '#nuclideCombobox, #resultsCard' \}\)/.test(h) &&
        /function fail\(message, fieldId\) \{\s*errors\.show\(message, fieldId\);\s*document\.getElementById\('resultsCard'\)\.classList\.add\('hidden'\);/.test(h) &&
        !/id="btnCalc"/.test(h) && !/\balert\(|\bconfirm\(/.test(noComments(h))) &&
      !/btnExportCsv[\s\S]{0,900}getElementById\('(refDateTime|targetDateTime)'\)/.test(decayHtml));
    check('dose: quantities are dose equivalents (no D\', no "whole body", no "worst case") (T20, T22)',
      !/D'\(0\)|D'\(t\)|D\(annual\)|whole body|worst case/.test(doseHtml) &&
      /Annual integrated H/.test(doseHtml) && /H\*\(10\), ambient/.test(doseHtml) &&
      /Integrate physical decay during exposure\?/.test(doseHtml));
    check('dose: no absolute claim that compliance is shown by personal dosimetry (T21; RD 1029/2022 art. 34)',
      [doseHtml, aboutHtml, read('docs/USER_GUIDE.md')].every(t =>
        !/[Cc]ompliance (with dose limits )?is (assessed|demonstrated) with personal dosimetry/.test(t)) &&
      // stated where the limits are compared and in the report (not repeated in the subtitle)
      /Indicative screening only<\/strong>[^`]*do not establish compliance/.test(doseHtml) &&
      /notes\.push\('H\*\(10\) and H\\'\(0\.07\) are area-monitoring quantities\. These operational-quantity estimates do not establish compliance/.test(doseHtml));
    check('dose: Archer is promised only where a fit exists; HVL/TVL are first layers (T23, T24)',
      /only where a fit exists for the nuclide and material/.test(doseHtml) &&
      !/Geometry, scatter, and source distribution effects are not modelled/.test(doseHtml) &&
      /full photon spectrum \(published fit\)/.test(doseHtml) &&
      /First HVL for/.test(doseHtml) && /Thickness \/ first HVL/.test(doseHtml) && !/n HVLs/.test(doseHtml));
    check('reports: decay header shows the half-life source, not the Γ status; timestamps name UTC and local (T34, T36)',
      /spec\.kind === 'decay'/.test(reportJs) && /Half-life source/.test(reportJs) && /kind: 'decay'/.test(decayHtml) &&
      /Z \(UTC\); local: /.test(reportJs) && /no published comparison is recorded in this app/.test(reportJs) &&
      /difference not reconciled/.test(reportJs) && !/reflects updated ICRP 107 decay data/.test(reportJs));
  }
  {
    // Copy audit 2026-10-03, phase 3 (T07-T15, T26-T30)
    const nuc = require(path.join(ROOT, 'data/nuclides.json')).nuclides;
    const eff = require(path.join(ROOT, 'data/effluent-scenarios.json'));
    const indexHtml3 = read('index.html');
    check('every curated K-air constant states its own source, and "Cornejo" only where it equals the published value (T07)',
      nuc.every(n => (n.gamma_Kair == null) === (n.gamma_Kair_source == null)) &&
      nuc.filter(n => /^Cornejo/.test(n.gamma_Kair_source || '')).length === 32 &&
      nuc.filter(n => /^Cornejo/.test(n.gamma_Kair_source || '')).every(n => n.cornejo_validation.gamma_Kair_Cornejo === n.gamma_Kair) &&
      /function gammaSourceLabel\(n\)/.test(indexHtml3) && /'gamma_Kair_source', 'record_origin'/.test(indexHtml3));
    check('properties: levels, photon lines and constants carry their real names and units (T08-T10)',
      !/Liquid effluent limit|Liquid effluent level|Extremity dose constant|G\/X ray|No significant G\/X\/AQ|Representative &#947; energy/.test(indexHtml3) &&
      /Individual discharge concentration level/.test(indexHtml3) && /Representative photon energy/.test(indexHtml3) &&
      /Parent-only photon spectrum; dose constants include the stated progeny/.test(indexHtml3) &&
      /G: gamma; X: X-ray; AQ: annihilation photons/.test(indexHtml3));
    check('properties: no unsupported claims in the notes; no invitation to edit the JSON; uses are "example applications" (T11-T13, T15)',
      !/more recent ICRP 107|equilibrium within hours|published conservative constant|can be edited directly|pure β⁻ emitter/.test(indexHtml3) &&
      /Example applications/.test(indexHtml3) && /do not indicate marketing authorisation/.test(indexHtml3) &&
      !/^SPECT: red cell/.test(nuc.find(n => n.id === 'Cr-51').clinical_use) &&
      !/MIBG therapy$/.test(nuc.find(n => n.id === 'I-131').clinical_use));
    check('properties: an empty cell states why (not tabulated / not calculated / see details) (T14)',
      /cellStatus\('Not tabulated'\)/.test(indexHtml3) && /cellStatus\('Not calculated'\)/.test(indexHtml3) &&
      /Extended results have no modality classification/.test(indexHtml3) &&
      !/<td class="num text-muted">—<\/td>\s*<td class="num">\$\{fmtGamma\(n\.gamma_H10\)\}/.test(indexHtml3));
    const params = Object.values(eff.parameters).flatMap(g => Object.values(g));
    check('effluent: every parameter has a short hint; provenance is listed apart (T30)',
      params.length === 22 && params.every(q => typeof q.hint === 'string' && q.hint.length > 10 && !/cell [A-Z]\d/.test(q.hint)) &&
      /p\.hint \|\| p\.source/.test(effluentHtml) && /id="paramSources"/.test(effluentHtml) && /id="sourceNotes"/.test(effluentHtml));
    check('effluent: receptor, geometries and retained fraction are described as modelled (T26-T28)',
      !/external immersion/.test(effluentHtml + JSON.stringify(eff)) && !/[Uu]p to \d+ m²|Covers real Spanish/.test(JSON.stringify(eff.geometries)) &&
      /^Model geometry: 10 × 10 × 3 m/.test(eff.geometries.L10.label) && /^Model geometry: 45 × 45 × 3 m/.test(eff.geometries.L45.label) &&
      /retained fraction as entered \(default: 100%\)/i.test(effluentHtml) &&
      !/reproduce the reference workbooks|so annual-average concentrations\s+are steady-state/.test(effluentHtml) &&
      !/Always one treatment/.test(JSON.stringify(eff)));
    check('effluent: STP activity is not called "to sewer", a small DF is never 0.0000, k is not also a coverage factor (T29)',
      !/To sewer/.test(effluentHtml) && /Activity reaching STP/.test(effluentHtml) && !/DF\.toFixed\(4\)/.test(effluentHtml) &&
      /const fmtDF = v => UTILS\.dec\(v >= 0\.001 \? v\.toFixed\(4\) : v\.toExponential\(2\)\)/.test(effluentHtml) &&
      !/k = 1/.test(effluentHtml + JSON.stringify(eff)) && /coverage factor 1/.test(effluentHtml));
  }
  {
    // Copy audit 2026-10-03, phase 4 (T31-T33, T35, T37, T38)
    const guide4 = read('docs/USER_GUIDE.md');
    const about4 = read('about.html');
    const hasGuideTool = fs.existsSync(path.join(ROOT, 'tools/build-about-guide.js'));
    check('the in-app guide is generated from docs/USER_GUIDE.md and is up to date (skipped inside a package without tools/)',
      !hasGuideTool || require(path.join(ROOT, 'tools/build-about-guide.js')).build() === about4);
    const gctx = vm.createContext({ console });
    for (const f of ['js/data.js', 'js/physics.js']) vm.runInContext(read(f), gctx);
    gctx.am = require(path.join(ROOT, 'data/icrp107-index.json')).nuclides.find(n => n.id === 'Am-241');
    gctx.tc = require(path.join(ROOT, 'data/nuclides.json')).nuclides.find(n => n.id === 'Tc-99m');
    const g = vm.runInContext(`({ lines: am.photons.length, gamma: PHYSICS.calcGammaConstants(am.photons).gammaH10,
      a6: CALC.activityAtTime(1000, tc.half_life_s / 3600, 6), t100: CALC.timeToActivity(1000, 100, tc.half_life_s / 3600) })`, gctx);
    check('guide examples are engine results: Am-241 (21 lines, 7.0), Tc-99m (500 MBq at 6 h, 20.0 h to 100 MBq) (T31)',
      g.lines === 21 && Math.abs(g.gamma - 7.0) < 0.05 && Math.abs(g.a6 - 500) < 1 && Math.abs(g.t100 - 20.0) < 0.05 &&
      [guide4, about4].every(t => /21 selected photon lines/.test(t) && /≈ 7\.0 μSv/.test(t) && /≈ 500 MBq/.test(t) && /≈ 20\.0 hours/.test(t) &&
        !/~50 X-ray|0\.48 μSv|20\.6 hours|~501 MBq/.test(t)),
      JSON.stringify(g));
    check('guide describes the real controls: no slider, no years, no 0–300 mm, no transmission curve, no Safe/Caution, no "EU RD" (T32)',
      [guide4, about4].every(t => !/slider|Converts to seconds|0–300 mm|Transmission curve|Safe \||⚠ Caution|EU RD 1029|cm, not m|Click \*\*"Search in ICRP 107"|is calculated instantly/.test(t) &&
        /Spanish Royal Decree 1029\/2022/.test(t) && /matches the selected unit \(m or cm\)/.test(t) &&
        /Calculators work offline with the complete local copy/.test(t)));
    check('ICRP permission notice makes no commercial-only exception (T33)',
      [read('THIRD_PARTY_NOTICES.md'), about4].every(t => !/relevant only if use\s+becomes commercial/.test(t) &&
        /ICRP publications retain\s+copyright; verify permission for the intended reuse/.test(t)));
    check('keyboard hint lists only the shortcuts of the page (T35)',
      /getElementById\('searchInput'\)\) \{\s*parts\.push\('<kbd>\/<\/kbd> search'/.test(uiJs) &&
      /getElementById\('nuclideSearch'\)/.test(uiJs) && !/<kbd>Esc<\/kbd> clear &nbsp;/.test(uiJs));
    check('About has in-page navigation to guide, methods, references and licences (T38)',
      /<nav class="about-toc" aria-label="On this page">/.test(about4) &&
      ['#user-guide', '#guide-data-quality-and-limitations', '#guide-references', '#licences', '#third-party-notices']
        .every(h => about4.includes(`href="${h}"`) && about4.includes(`id="${h.slice(1)}"`)));
    check('user-facing strings carry no audit history, and long method notes are collapsible (T37)',
      !/audit 20\d\d/.test(JSON.stringify(require(path.join(ROOT, 'data/effluent-scenarios.json')))) &&
      /<summary>Shielding methods available<\/summary>/.test(doseHtml) && /<summary class="card-title"[^>]*>Reference &amp; data notes/.test(read('index.html')));
  }
  check('decay names the denominator as mass of material, never "vial weight" (copy audit T04)',
    /Mass of material being assessed/.test(decayHtml) && !/Vial \/ container weight|Vial_weight/.test(decayHtml) &&
    /state whether it includes the container/.test(decayHtml));
  {
    // Audit 2026-10-04, A01/A07
    const iRender = decayHtml.indexOf("card.classList.remove('hidden')");
    const iTarget = decayHtml.indexOf('Target activity must be a non-negative number');
    check('decay validates the target activity before any result is rendered; non-numeric text is rejected (A01)',
      iTarget > 0 && iTarget < iRender && /const AtgtRaw   = AtgtEmpty \? NaN : UTILS\.parseNumber\(AtgtText\);/.test(decayHtml) &&
      !/parseFloat\(document\.getElementById\('Atarget'\)/.test(decayHtml));
    check('a zero target is a state shared by the screen and the report, never hidden (A01)',
      /if \(Atgt_MBq === 0\) return 'zero'/.test(decayHtml) &&
      /zero:\s+'A target of zero is never reached in finite time/.test(decayHtml) &&
      /\$\{TARGET_TEXT\.zero\}/.test(decayHtml) &&
      (decayHtml.match(/if \(Number\.isFinite\((r\.)?AtgtRaw\)\)/g) || []).length === 2 &&
      !/AtgtRaw > 0/.test(decayHtml));
    const finiteAfter = (html, v) => new RegExp(
      `const ${v}\\s*= CALC\\.convertActivity\\(A0raw, A0unit, '[MG]Bq'\\);[^]{0,250}?if \\(!Number\\.isFinite\\(${v}\\)\\)`).test(html);
    check('decay, dose and effluent reject overflow after unit conversion and products (A07)',
      finiteAfter(decayHtml, 'A0_MBq') && finiteAfter(doseHtml, 'A0_GBq') &&
      /Number\.isFinite\(1e6 \* A0_GBq \* t_h \* nAdmin \/ \(d_m \* d_m\)\)/.test(doseHtml) &&
      /\[out\.s1\.total_mSv_y, out\.s2\.total_mSv_y\]\.every\(Number\.isFinite\)/.test(effluentHtml));
  }
  {
    // Audit 2026-10-04, A02-A06: documents and notices
    const notices = read('THIRD_PARTY_NOTICES.md');
    const about5 = read('about.html');
    const readme5 = read('README.md');
    const acceptance5 = read('docs/ACCEPTANCE_TEST.md');
    check('README describes the Archer fit by its real quantity and keeps no change history (A02)',
      !/published fits are H\\\*\(10\) broad-beam/.test(readme5) && !/Recent Improvements/.test(readme5) &&
      /docs\/CHANGELOG\.md/.test(readme5) && /not a description of the current behaviour/.test(read('docs/CHANGELOG.md')));
    // v1.23.0: Y-90 is no longer a calculation case — its container values are
    // hypothetical, so the sheet lists it under the accepted limits, outside the validation
    check('acceptance sheet counts its A cases and keeps Y-90 out of the validation, as hypothetical values (A03)',
      (() => {
        const nA = (acceptance5.match(/^\| A\d+ \|/gm) || []).length;
        return acceptance5.includes(`____ / ${nA} `) && !/^\| A\d+ \|[^\n]*Y-90/m.test(acceptance5) &&
          /Y-90: los valores de radiación de frenado de cada contenedor son \*\*hipotéticos\*\*[^\n]*queda fuera de esta validación/.test(acceptance5) &&
          !/estimaciones|estimates/.test(acceptance5) && !/sin dispersión ni distribución de fuente/.test(acceptance5);
      })());
    check('notices state the ICRP 74 / ICRP 119 permission status apart from the ICRP-07 licence (A04)',
      [notices, about5].every(t => /No permission on file\./.test(t) &&
        /reuse permission was requested from ICRP on 2026-10-15 and is\s+pending/.test(t) && /That licence covers the decay data package only/.test(t)));
    check('notices do not claim that references/ travels in the distribution package (A05)',
      [notices, about5].every(t => !/article itself is\s+redistributed unmodified/.test(t) &&
        /distribution\s+package contains only the transcribed parameters/.test(t) &&
        /distribution package does not include/.test(t)));
  }
  check('decay validates the material mass before any result is rendered',
    decayHtml.indexOf('Mass of material must be a positive number') > 0 &&
    decayHtml.indexOf('Mass of material must be a positive number') <
    decayHtml.indexOf("card.classList.remove('hidden')"));
  check('decay CSV is rectangular and repeats self-describing version and scenario metadata',
    [
      'App_version', 'App_build', 'Database_version', 'Exported_UTC',
      'Nuclide', 'Half_life_h', 'Initial_activity_input',
      'Initial_activity_unit', 'Initial_activity_MBq', 'Reference_datetime',
      'Target_datetime', 'Material_mass_input', 'Material_mass_unit',
      'Clearance_level_kBq_per_kg',
    ].every(field => decayHtml.includes(`'${field}'`)) &&
    /UTILS\.APP_VERSION, UTILS\.APP_BUILD,[\s\S]{0,300}?\(dbMeta\.version \|\| ''\)/.test(decayHtml) &&
    /const csv = \[headers, \.\.\.rows\]/.test(decayHtml));
  check('deployment docs build distributions from an allowlist, never the working folder',
    /allowlist/i.test(developmentMd) && /data\/sources\//.test(developmentMd) &&
    !/Distribute the complete project folder/.test(developmentMd));
  check('deployment docs scope reproducibility to canonical Git blobs, epoch and Node/zlib toolchain',
    /canonical blobs of `HEAD`/.test(developmentMd) && /same commit,\s*\nepoch and Node\/zlib toolchain/.test(developmentMd) &&
    /compressed bytes are not promised to match/.test(developmentMd));

  console.log();

  console.log('Test 11: effluent page (NUREG/CR-5814 Scenarios 1 and 2) wiring');
  const effluentJs = read('js/effluent.js');
  // tools/ is not shipped: inside a built package the allowlist check is
  // replaced by the presence of the files it must have copied.
  const hasTools = fs.existsSync(path.join(ROOT, 'tools/build-package.js'));
  const buildPackageJs = hasTools ? read('tools/build-package.js') : '';
  const effluentCtx = vm.createContext({});
  vm.runInContext(read('data/effluent-scenarios-data.js') + ';this.__E = EFFLUENT_DATA;', effluentCtx);
  check('effluent-scenarios-data.js is the exact twin of effluent-scenarios.json',
    JSON.stringify(effluentCtx.__E) === JSON.stringify(JSON.parse(read('data/effluent-scenarios.json'))));
  check('every page links the effluent page in its navigation',
    [indexHtml, decayHtml, doseHtml, caregiverHtml, aboutHtml].every(html =>
      /<nav class="site-nav"[\s\S]*?href="effluent\.html"[\s\S]*?<\/nav>/.test(html)) &&
    /href="effluent\.html" class="active"/.test(effluentHtml));
  check('service worker precaches the effluent page, module and embedded data',
    ['./effluent.html', './js/effluent.js', './data/effluent-scenarios-data.js'].every(a => swJs.includes(`'${a}'`)));
  check(hasTools ? 'package allowlist includes the effluent page and data'
                 : 'packaged copy contains the effluent page and data',
    hasTools
      ? /'effluent\.html'/.test(buildPackageJs) &&
        /'data\/effluent-scenarios\.json', 'data\/effluent-scenarios-data\.js'/.test(buildPackageJs)
      : ['effluent.html', 'js/effluent.js', 'data/effluent-scenarios.json', 'data/effluent-scenarios-data.js']
          .every(rel => fs.existsSync(path.join(ROOT, rel))));
  check('no stale reference to the old effluent-scenario2 data file remains',
    ![effluentHtml, effluentJs, swJs, buildPackageJs].some(t => /effluent-scenario2|EFFLUENT_S2_DATA/.test(t)));
  check('effluent page loads its embedded data before the module, and the module uses both pure physics functions',
    effluentHtml.indexOf('data/effluent-scenarios-data.js') < effluentHtml.indexOf('js/effluent.js') &&
    /CALC\.sewerInspectorScenario1/.test(effluentJs) && /CALC\.sludgeOperatorScenario2/.test(effluentJs) &&
    !/document\./.test(effluentJs));
  check('effluent page reads every data-file parameter of all groups, both coefficients and locks I-131 cycles',
    /for \(const key of Object\.keys\(PG\[s\]\)\) \{\s*const p = PG\[s\]\[key\];\s*input\[s\]\[key\] = readNumber/.test(effluentHtml) &&
    /\(p\.positive && !\(v > 0\)\)/.test(effluentHtml) && /if \(outOfRange\(p, input\[s\]\[key\]\)\)/.test(effluentHtml) &&
    /const SCEN = \['common', 's1', 's2'\]/.test(effluentHtml) &&
    /k1_nSv_h_per_Bq_m3: nd\.k_ext\.s1\.value/.test(effluentHtml) &&
    /k2_nSv_h_per_Bq_m3: nd\.k_ext\.s2 \? nd\.k_ext\.s2\[geometry\]\.value : null/.test(effluentHtml) &&
    /cycles_locked \? 1 :/.test(effluentHtml));
  check('source term reads the in-hospital fraction and the decay-tank flag of every nuclide',
    /const el = f => document\.getElementById\(`st_\$\{i\}_\$\{f\}`\);/.test(effluentHtml) &&
    /fraction_in_hospital: readNumber\(el\('fraction_in_hospital'\)\)/.test(effluentHtml) &&
    /controlled: el\('controlled'\)\.checked/.test(effluentHtml) &&
    !/fraction_to_sewer/.test(effluentHtml + effluentJs) &&
    /tank_limit_GBq_y/.test(effluentJs));
  check('facility selector fills the Scenario 1 water volume and a manual edit switches it to Custom',
    /volInput\.value = UTILS\.inputValue\(presets\[facSel\.value\]\.water_volume_m3_y\)/.test(effluentHtml) &&
    /facSel\.value = match \|\| 'custom'/.test(effluentHtml));
  check('the two scenarios are reported separately and never added together',
    /never added together/.test(effluentHtml) && /not added together/.test(effluentHtml) &&
    !/s1\.total_mSv_y\s*\+\s*[^;]*s2\.total_mSv_y/.test(effluentHtml + effluentJs));
  check('a nuclide without a Scenario 2 coefficient keeps its inhalation, shows external n/a (not zero) and makes the total partial',
    /partial: noK2/.test(effluentJs) && /complete: missing2\.length === 0/.test(effluentJs) &&
    /not zero/.test(effluentHtml) && /PARTIAL SUM/.test(effluentHtml));
  check('effluent CSV is rectangular and self-describing (versions, completeness on every row)',
    /'App_version', 'App_build', 'Database_version', 'Effluent_data_version', 'Exported_UTC'/.test(effluentHtml) &&
    /'Scenario_complete', 'Missing_pathways'/.test(effluentHtml));
  check('effluent report overrides the point-source disclaimer and nuclide header',
    /disclaimer: 'Generic screening estimate/.test(effluentHtml) && /headerRows:/.test(effluentHtml) &&
    /spec\.disclaimer \|\| DISCLAIMER/.test(reportJs) && /spec\.headerRows/.test(reportJs));
  check('effluent page states it is not a complete discharge assessment and uses public inhalation coefficients',
    /not a complete discharge assessment/.test(effluentHtml) && /members of the public/.test(effluentHtml));

  console.log();

  console.log('Test 12: regulatory values wiring (audit 2026-10-03)');
  const regulatoryJs = read('js/regulatory.js');
  const indexHtml2 = read('index.html');
  const regCtx = vm.createContext({});
  vm.runInContext(read('data/regulatory-data.js') + ';this.__R = REGULATORY_DATA;', regCtx);
  check('regulatory-data.js is the exact twin of regulatory.json',
    JSON.stringify(regCtx.__R) === JSON.stringify(JSON.parse(read('data/regulatory.json'))));
  check('decay.html resolves Table A1 through REGULATORY for curated and extended entries',
    /REGULATORY\.clearanceA1\(n\.id\)/.test(decayHtml) && !/n\.clearance_a1_kBq_per_kg/.test(decayHtml) &&
    !/not in RD 1217\/2024 Table A\.1/.test(decayHtml) && !/Table A\.1/.test(decayHtml));
  check('decay.html evaluates the Table B exemption criteria a) and b) separately, b) only up to 1000 kg',
    /REGULATORY\.exemptionB\(n\.id\)/.test(decayHtml) && /weight_kg > 1000/.test(decayHtml) &&
    /a\) Source, total activity/.test(decayHtml) && /b\) Material, moderate quantity/.test(decayHtml));
  check('index.html shows A1, B and e(g) from REGULATORY and no longer labels e(g) as ICRP 107',
    /REGULATORY\.clearanceA1\(id\)/.test(indexHtml2) && /REGULATORY\.exemptionB\(id\)/.test(indexHtml2) &&
    /REGULATORY\.dischargeLevel\(id\)/.test(indexHtml2) && !/Sv\/Bq, ICRP 107/.test(indexHtml2) &&
    !/calcEffluentLimit/.test(indexHtml2 + read('js/icrp107-loader.js')));
  check('regulatory module has no DOM access and keeps the not-tabulated texts in the data file',
    !/document\./.test(regulatoryJs) && /not_tabulated_a1/.test(regulatoryJs));
  check('service worker precaches the regulatory module and data; package allowlist includes the data',
    ["./js/regulatory.js", "./data/regulatory-data.js"].every(a => swJs.includes(`'${a}'`)) &&
    (!hasTools || /'data\/regulatory\.json', 'data\/regulatory-data\.js'/.test(buildPackageJs)));
  check('Properties reaches identifiers that exist only in the regulatory tables (Nb-98), calculators disabled (H-11)',
    /function allIds\(\)/.test(regulatoryJs) && /function regulatoryOnlyMatches\(query\)/.test(indexHtml2) &&
    /function showRegulatoryOnly\(id\)/.test(indexHtml2) && /btnDecay'\)\.parentElement\.classList\.add\('hidden'\)/.test(indexHtml2) &&
    /_regOnly: true/.test(indexHtml2));
  check('no user-facing page cites ICRP 119 Annex F for the discharge levels',
    ![indexHtml2, decayHtml, effluentHtml, aboutHtml].some(t => /ICRP 119 Annex F/.test(t)));

  console.log();

  console.log('Test 13: caregiver page (port of Dosis_acompanantes_simple_v2.1.xlsx)');
  const caregiverJs = read('js/caregiver.js');
  const cgData = JSON.parse(read('data/caregiver.json'));
  const cgCtx = vm.createContext({ console });
  vm.runInContext(read('data/caregiver-data.js') + ';this.__CD = CAREGIVER_DATA;', cgCtx);
  check('caregiver-data.js is the exact twin of caregiver.json',
    JSON.stringify(cgCtx.__CD) === JSON.stringify(cgData));
  vm.runInContext(caregiverJs + ';this.__CG = CAREGIVER;', cgCtx);
  const CG = cgCtx.__CG;
  CG.setData(cgData);
  // The workbook's preloaded case: the page defaults plus its 3-day restriction
  // in both rows (the page leaves the days empty since v1.17.1)
  const wbInput = () => { const x = CG.defaultInput(); x.rows.day.days = 3; x.rows.sleep.days = 3; return x; };
  const relEq = (a, b, tol = 1e-9) => Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
  const base = wbInput();
  const o = CG.evaluate(base);
  // Values of the workbook's preloaded case (sheet Dosis D5–D41, as calculated by Excel)
  check('default case reproduces the workbook: dose per cycle and per treatment, margin',
    relEq(o.perCycle_mSv, 0.488270752476576) && relEq(o.treatment_mSv, 2.92962451485945) &&
    relEq(o.margin_mSv, 0.0703754851405458) && o.status === 'Within the applied criterion' && o.warnings.length === 0,
    `${o.perCycle_mSv} / ${o.treatment_mSv} / ${o.status}`);
  check('default case reproduces the workbook: fr, fn, rows and maximum hours',
    relEq(o.fr, 0.25) && relEq(o.fn, 2.33333333333333) && o.maxHours === 14 &&
    relEq(o.rows.day.dose_mSv, 0.149654748272833) && relEq(o.rows.sleep.dose_mSv, 0.338616004203743) &&
    relEq(o.kinetics.Iinf, 0.000598618993091333) && relEq(o.kinetics.Itail, 0.000409564254266483));
  check('default case reproduces the workbook: inverse calculations',
    relEq(o.inverse.maxRate_uSv_h, 15.3603302306333) && relEq(o.inverse.floor_mSv, 0.897928489636999) &&
    relEq(o.inverse.minRestriction_d, 2.91709788110968) && o.inverse.adopted_d === 3 &&
    relEq(o.inverse.doseAtAdopted_mSv, 2.92962451485945) &&
    o.inverse.adoptedNote === 'The cohabitation table covers the adopted restriction');
  const curveRef = { 0: 8.38066590327866, 1: 5.51785451986307, 2: 3.96163300418015, 5: 1.79140356086076,
    10: 1.01251716839319, 20: 0.899813267863821, 30: 0.897959490858087, 60: 0.897928489774953 };
  const cv = CG.curve(base).points;
  check('curve reproduces sheet Curva (29 points, sampled values)',
    cv.length === 29 && Object.entries(curveRef).every(([d, v]) => relEq(cv.find(p => p.days === Number(d)).dose_mSv, v)));
  const sc = CG.selfCheck(base);
  check('self-check: independent formulation and the 9 workbook v6 reference cases pass',
    sc.ok && sc.items.filter(i => i.reference).length === 9);
  const mod = f => { const x = wbInput(); f(x); return CG.evaluate(x); };
  check('discharge after the fast phase: slow half-life only, fast half-life not required, warning shown',
    (() => { const r = mod(x => { x.discharge_h = 24; x.rate_1m_uSv_h = 7; x.T_fast_h = null; });
      return r.ready && relEq(r.treatment_mSv, 2.10449073719245) && r.warnings.some(w => /slow phase/.test(w)); })());
  check('validation messages: fast > slow half-life, hours over 24, distance without factor, missing criterion',
    /0 < T fast ≤ T slow/.test(mod(x => { x.T_fast_h = 50; }).status) &&
    /exceeds 24 hours/.test(mod(x => { x.rows.day.h_after = 20; }).status) &&
    /distance without a valid factor/.test(mod(x => { x.rows.day.d_during = 0.25; }).status) &&
    /positive dose criterion is missing/.test(mod(x => { x.category = 'other'; }).status));
  check('inverse branches: unattainable, not dependent on the restriction, restriction does not reduce the dose',
    mod(x => { x.rows.day.d_during = 0.1; }).inverse.minRestrictionCode === 'unattainable_reduce' &&
    mod(x => { x.rows.sleep.h_after = 0; x.rows.sleep.d_after = null; }).inverse.minRestrictionCode === 'not_dependent' &&
    // fr > fn (more contact during than after): 0 d if that meets the criterion, else "restriction increases"
    mod(x => { x.rows.day.d_during = 0.5; x.rows.sleep.h_after = 0; }).inverse.minRestriction_d === 0 &&
    mod(x => { x.rows.day.d_during = 0.5; x.rows.sleep.h_after = 0; x.rate_1m_uSv_h = 300; }).inverse.minRestrictionCode === 'restriction_increases');
  check('profile warnings: DOTATATE profile on PSMA, Lu-177 profile on I-131; SmPC minimum raises the adopted restriction',
    mod(x => { x.profile = 'dotatate_measured'; }).warnings.some(w => /DOTATATE/.test(w)) &&
    mod(x => { x.radiopharmaceutical = 'I-131'; }).warnings.some(w => /Lu-177 profile/.test(w)) &&
    (() => { const r = mod(x => { x.spc_min_restriction_d = 7; }); return r.inverse.adopted_d === 7 && r.warnings.some(w => /SmPC/.test(w)) &&
      r.inverse.adoptedNote === 'The cohabitation table uses fewer days than the adopted restriction'; })());
  check('own measurements: factor = rate / rate at 1 m; repeated distances give no factor',
    (() => { const r = mod(x => { x.profile = 'own'; x.own_measurements[0] = { distance_m: 0.1, rate_uSv_h: 90 }; });
      const dup = mod(x => { x.profile = 'own'; x.own_measurements[0] = { distance_m: 0.1, rate_uSv_h: 90 }; x.own_measurements[1] = { distance_m: 0.1, rate_uSv_h: 80 }; });
      return r.ready && r.rows.sleep.fAfter === 6 && !dup.ready && /no factor|without a valid factor/.test(dup.status); })());
  check('caregiver module has no DOM access; page loads data before the module and uses its API',
    !/document\./.test(caregiverJs) &&
    caregiverHtml.indexOf('data/caregiver-data.js') < caregiverHtml.indexOf('js/caregiver.js') &&
    /CAREGIVER\.evaluate\(input, data\)/.test(caregiverHtml) && /CAREGIVER\.curve\(input, data\)/.test(caregiverHtml) &&
    /CAREGIVER\.selfCheck\(input, data\)/.test(caregiverHtml));
  check('service worker precaches the caregiver page, module and data; package allowlist includes them',
    ['./caregiver.html', './js/caregiver.js', './data/caregiver-data.js'].every(a => swJs.includes(`'${a}'`)) &&
    (hasTools
      ? /'caregiver\.html'/.test(buildPackageJs) && /'data\/caregiver\.json', 'data\/caregiver-data\.js'/.test(buildPackageJs)
      : ['caregiver.html', 'js/caregiver.js', 'data/caregiver.json', 'data/caregiver-data.js'].every(rel => fs.existsSync(path.join(ROOT, rel)))));
  check('every page links the caregiver page; criteria are not presented as regulatory values',
    [indexHtml, decayHtml, doseHtml, effluentHtml, aboutHtml].every(html =>
      /<nav class="site-nav"[\s\S]*?href="caregiver\.html"[\s\S]*?<\/nav>/.test(html)) &&
    /href="caregiver\.html" class="active"/.test(caregiverHtml) &&
    /not values fixed by regulation for this treatment/.test(caregiverHtml) && /not values fixed by regulation/.test(cgData.criteria_note));
  check('review fix 1: no inverse result or curve when the common restriction would exceed 24 h/d',
    (() => { const x = wbInput(); x.rate_1m_uSv_h = 10;
      x.rows.day = { days: 0, h_during: 20, d_during: 1, h_after: 0, d_after: null };
      x.rows.sleep = { days: 3, h_during: 8, d_during: 1, h_after: 8, d_after: 0.1 };
      const r = CG.evaluate(x);
      return r.ready && r.inverse.minRestrictionCode === 'infeasible_common' && r.inverse.adopted_d === null &&
        r.inverse.floor_mSv === null && Number.isFinite(r.inverse.maxRate_uSv_h) && CG.curve(x).points.length === 0; })());
  check('review fix 2: a negative product-information minimum is rejected',
    /Invalid minimum restriction/.test(mod(x => { x.rows.sleep.h_after = 0; x.spc_min_restriction_d = -3; }).status) &&
    mod(x => { x.rows.sleep.h_after = 0; x.spc_min_restriction_d = -3; }).inverse.adopted_d === null);
  check('review fix 3: rejected inputs give no curve and a self-check that is not OK',
    (() => { const x = wbInput(); x.rows.day.h_after = 20; const s = CG.selfCheck(x);
      return CG.curve(x).points.length === 0 && s.ok === false && s.currentOk === null && s.referencesOk === true; })());
  check('review fix 4: the caregiver CSV carries warnings, adopted note and self-check state',
    /'Status', 'Warnings', 'Adopted_restriction_note', 'Self_check'/.test(caregiverHtml) && /out\.warnings\.join\(' \| '\)/.test(caregiverHtml));
  check('kinetics presets: every preset is complete, its profile exists and it gives a ready result with the default case',
    cgData.kinetic_presets.length === 7 && cgData.kinetic_presets.every(p => {
      const x = wbInput();
      for (const f of ['radiopharmaceutical', 'fast_end_h', 'T_fast_h', 'T_slow_h', 'cycles', 'profile']) x[f] = p[f];
      x.rows.day.d_during = x.rows.day.d_after = 1;
      const r = CG.evaluate(x);
      return cgData.profiles[p.profile] && r.ready && r.warnings.length === 0 && p.source.length > 40; }));
  check('the default preset is the workbook kinetics (default case unchanged)',
    (() => { const p = cgData.kinetic_presets.find(q => q.key === cgData.defaults.preset);
      return ['radiopharmaceutical', 'fast_end_h', 'T_fast_h', 'T_slow_h', 'cycles', 'profile'].every(f => p[f] === cgData.defaults[f]); })());
  // Foro CSN-SEPR-SEFM (2011) Tables 3.B 3 (ablation, Tef 3 d) and 3.B 4 (metastases, 5 d), partner < 60 years:
  // RD 2 mSv; normal 6 h at 1 m + 8 h at 0.1 m (= 0.4 m); restriction: sleeping apart. Its «Tef» is 1/λ,
  // so the presets store Tef·ln 2 as half-life; restriction days rounded to the nearest day as printed.
  const foro = { i131_ablation: [0, 0, 1, 2, 3, 3, 4, 5], i131_metastases: [0, 2, 4, 6, 8, 10, 11, 13] };
  check('I-131 presets reproduce the Foro restriction tables (partner < 60 years), confirming Tef = mean life',
    Object.entries(foro).every(([key, days]) => {
      const p = cgData.kinetic_presets.find(q => q.key === key);
      return [5, 10, 15, 20, 25, 30, 35, 40].every((rate, i) => {
        const x = wbInput();
        Object.assign(x, { rate_1m_uSv_h: rate, fast_end_h: 0, T_fast_h: null, T_slow_h: p.T_slow_h, cycles: 1,
          profile: 'i131_approx', radiopharmaceutical: 'I-131', category: 'other', manual_criterion_mSv: 2 });
        const inv = CG.evaluate(x).inverse;
        return Math.round(inv.minRestriction_d) === days[i];
      });
    }));
  check('caregiver page applies presets to the kinetics fields only and switches to Custom on manual edits',
    /const PRESET_FIELDS = \['radiopharmaceutical', 'fast_end_h', 'T_fast_h', 'T_slow_h', 'cycles', 'profile'\]/.test(caregiverHtml) &&
    /\$\('preset'\)\.value = match \? match\.key : 'custom'/.test(caregiverHtml));
  check('caregiver chart follows the live theme; report and CSV are self-describing',
    /addEventListener\('nm-theme-change', applyCurveChartTheme\)/.test(caregiverHtml) &&
    /'App_version', 'App_build', 'Caregiver_data_version', 'Exported_UTC'/.test(caregiverHtml) &&
    /omitCommonSources: true/.test(caregiverHtml) && /spec\.omitCommonSources/.test(reportJs));

  console.log();

  console.log('Test 14: audit 2026-10-14 regressions (N-01, N-02, N-03, N-06, N-07, N-08, N-09)');
  // N-01: Decay chart on a LINEAR time axis with {x, y} points. A category axis
  // with `max` in time units is read as an index by Chart.js (Lu-177 cut at 7.1 of 33 d).
  check('N-01: decay chart uses a linear time axis with {x, y} data, no category labels',
    /x: \{\s*type: 'linear',\s*min: 0,\s*max: tMax_h \* unitFactor/.test(decayHtml) &&
    /vals = pts\.map\(\(p, i\) => \(\{ x: xs\[i\], y: valueAt\(p\.A\) \}\)\)/.test(decayHtml) &&
    !/data: \{\s*labels,/.test(decayHtml) && !/closestIdx/.test(decayHtml));
  check('N-01: elapsed-time and Table A1 marks sit at their exact time',
    /const orangeLineData = \[\{ x: t_h \* unitFactor, y: valueAt\(CALC\.activityAtTime\(A0_MBq, T_half_h, t_h\)\) \}\]/.test(decayHtml) &&
    /data: \[\{ x: t_cross_h \* unitFactor, y: clearLevel \}\]/.test(decayHtml));
  // N-08: Dose mark at the exact requested distance, grid extended past 5 m when needed
  check('N-08: dose chart uses a linear distance axis and marks the exact distance',
    /x: \{\s*type: 'linear',\s*min: 0\.10,\s*max: dMax/.test(doseHtml) &&
    /const dMax = Math\.max\(5, d_m \* 1\.2\)/.test(doseHtml) &&
    /const orangeMarkWB = d_m >= 0\.10 \? \[\{ x: d_m, y: rateWB\(d_m\) \}\] : \[\]/.test(doseHtml) &&
    !/closestDistIdx/.test(doseHtml));

  // N-02: beta endpoint = last row of each BET block (N = 0), plus beta yield per decay
  const idx107 = JSON.parse(read('data/icrp107-index.json'));
  const i107 = new Map(idx107.nuclides.map(n => [n.id, n]));
  // Endpoints read from the last row of the ICRP-07.BET blocks (checked by hand)
  const BET_ENDPOINTS = { 'Lu-177': 0.4978, 'K-42': 3.52545, 'Tc-99m': 0.43618, 'Y-90': 2.2801, 'Co-60': 1.49139, 'O-15': 1.732 };
  check('N-02: ICRP 107 index stores the BET endpoint, not the previous grid node',
    Object.entries(BET_ENDPOINTS).every(([id, e]) => i107.get(id) && i107.get(id).e_max_beta_MeV === e));
  check('N-02: beta yield per decay = integral of the BET spectrum (Lu-177 ≈ 1, Tc-99m minor branch 3.7e-5, Ga-68 0.89)',
    Math.abs(i107.get('Lu-177').beta_yield_per_decay - 1) < 0.01 &&
    Math.abs(i107.get('Tc-99m').beta_yield_per_decay - 3.705e-5) < 1e-7 &&
    Math.abs(i107.get('Ga-68').beta_yield_per_decay - 0.8901) < 1e-3);
  const curated = JSON.parse(read('data/nuclides.json')).nuclides;
  check('N-02: curated beta endpoints and yields are in sync with the index; chains flagged',
    curated.filter(n => !n.e_max_beta_chain && n.e_max_beta_MeV != null).every(n =>
      i107.get(n.id) && n.e_max_beta_MeV === i107.get(n.id).e_max_beta_MeV && n.beta_yield_per_decay === i107.get(n.id).beta_yield_per_decay) &&
    ['Ra-223', 'Ac-225'].every(id => { const n = curated.find(x => x.id === id); return n.e_max_beta_chain === true && Math.abs(n.beta_yield_per_decay - 2) < 0.01; }) &&
    curated.find(n => n.id === 'Y-90').e_max_beta_MeV === 2.2801);
  check('N-02: Properties labels the value as the highest endpoint and flags minor branches and chain progeny',
    /function betaEnergyItem\(n\)/.test(indexHtml) && /MeV — highest endpoint over all β branches/.test(indexHtml) &&
    /minor β branch/.test(indexHtml) && /from progeny in the decay chain/.test(indexHtml) &&
    !/Endpoint energy \(MeV\)/.test(indexHtml));

  // N-07: a 0-day solution never uses the "during" hours and must not be rejected
  check('N-07: caregiver keeps the 0-day solution when the common "during" schedule exceeds 24 h/d',
    (() => {
      const x = wbInput(); x.rate_1m_uSv_h = 2;
      x.rows.day = { days: 0, h_during: 20, d_during: 1, h_after: 0, d_after: null };
      x.rows.sleep = { days: 3, h_during: 8, d_during: 1, h_after: 8, d_after: 0.1 };
      const r = CG.evaluate(x);
      return r.inverse.adopted_d === 0 && r.inverse.minRestriction_d === 0 && r.inverse.minRestrictionCode === null &&
        r.inverse.floor_mSv === null && Math.abs(r.inverse.doseAtAdopted_mSv - 0.997698321818888) < 1e-9;
    })());

  // N-03: every curated half-life names its source and matches it
  const ddepRef = { 'Lu-177': 6.6443 * 86400, 'Y-90': 2.6684 * 86400, 'O-15': 122.266, 'Mo-99+Tc-99m': 2.7479 * 86400, 'Tc-99m': 6.0067 * 3600, 'I-131': 8.0233 * 86400 };
  check('N-03: every curated half-life has a half_life_source (ICRP 107 or DDEP)',
    curated.every(n => /^(ICRP Publication 107 \(2008\)|DDEP — LNHB\/CEA Table de Radionucléides)/.test(n.half_life_source || '')));
  check('N-03: values attributed to ICRP 107 match the index within 0.015 %',
    curated.filter(n => n.half_life_source === 'ICRP Publication 107 (2008)').every(n => {
      const t = i107.get(n.id === 'Mo-99+Tc-99m' ? 'Mo-99' : n.id).half_life_s; return Math.abs(n.half_life_s / t - 1) <= 1.5e-4; }));
  check('N-03: replaced values equal the DDEP recommended value (Lu-177 6.6443 d, Y-90 2.6684 d, O-15 122.266 s, Mo-99 2.7479 d); K-42 = ICRP 107',
    Object.entries(ddepRef).every(([id, t]) => Math.abs(curated.find(n => n.id === id).half_life_s / t - 1) <= 1.5e-4) &&
    curated.find(n => n.id === 'K-42').half_life_s === i107.get('K-42').half_life_s &&
    curated.find(n => n.id === 'Y-90').half_life_display === '64.04 h');
  check('N-03: reports and Properties show the half-life source',
    /function halfLifeSource\(n\)/.test(reportJs) && /<td>Half-life source<\/td><td>\$\{esc\(halfLifeSource\(n\)\)\}/.test(reportJs) &&
    /n\.half_life_source\.startsWith\('DDEP'\)/.test(indexHtml) && !/no per-nuclide half-life reference/.test(reportJs));

  // N-06: presentation
  check('N-06: Properties modality tags use the filter labels (Therapy, Other…)',
    /label = \{ PET:'PET', SPECT:'SPECT', therapy:'Therapy', brachytherapy:'Brachytherapy', other:'Other' \}/.test(indexHtml));
  check('N-06: caregiver shows 3 significant figures; the CSV keeps 6',
    /v\.toPrecision\(3\)\)\) : '—'\);/.test(caregiverHtml) && /toPrecision\(6\)/.test(caregiverHtml));
  check('N-06: effluent tables put E (mSv/y) right after the nuclide',
    (effluentHtml.match(/<th>Nuclide<\/th>\s*<th class="text-right">E \(mSv\/y\)<\/th>/g) || []).length === 2);
  check('N-06: decay concentration chart uses a logarithmic y axis',
    /y: showConcentration \? \{\s*type: 'logarithmic'/.test(decayHtml));

  // N-09: every page registers the service worker
  check('N-09: every page registers the service worker (direct entry also installs the offline cache)',
    [indexHtml, decayHtml, doseHtml, effluentHtml, caregiverHtml, aboutHtml].every(h =>
      /navigator\.serviceWorker\.register\('sw\.js'\)/.test(h)));

  console.log();

  console.log('Test 15: photon-spectrum chart in the Properties detail panel');
  const indexHtml15 = read('index.html');
  check('Properties loads the local Chart.js and has one spectrum renderer for curated and extended entries',
    /<script src="js\/chart\.umd\.min\.js"><\/script>/.test(indexHtml15) &&
    (indexHtml15.match(/function renderSpectrum\(/g) || []).length === 1 &&
    (indexHtml15.match(/<tbody>\$\{rows\}<\/tbody>/g) || []).length === 1 &&
    !/Photon spectrum \(filtered\)/.test(indexHtml15) &&
    /renderSpectrum\(n\.photons, \{ id: n\.id \}\)/.test(indexHtml15) &&
    /renderSpectrum\(icrpNuclide\.photons, \{ id: n\.id, chain: !!n\.chain_members \}\)/.test(indexHtml15));
  check('spectrum chart: linear energy axis, logarithmic y axis by default (linear on request), bars as {x, y} points',
    /type: 'linear', min: 0, grace: '3%'/.test(indexHtml15) && /type: 'logarithmic', min: yMin, max: yMax/.test(indexHtml15) &&
    /let spectrumScale = 'log';/.test(indexHtml15) && /data-spectrum-scale="linear"/.test(indexHtml15) &&
    /type: 'bar'/.test(indexHtml15) && /x: c\.energy_keV,/.test(indexHtml15));
  check('dose-share view uses the Γ calculation itself (PHYSICS.calcGammaConstants) and states the chain caveat',
    /const calc = PHYSICS\.calcGammaConstants\(photons\)/.test(indexHtml15) &&
    /100 \* c\.contrib_H10 \/ calc\.gammaH10/.test(indexHtml15) &&
    /Share of the parent's lines only; the stored Γ includes the progeny/.test(indexHtml15));
  check('spectrum colours come from theme tokens (light and dark) and follow the live theme',
    /--spectrum-g:\s*#2e8b57/.test(styleCss) && /--spectrum-g:\s*#3fa874/.test(styleCss) &&
    /spectrum: \{ G: token\('--spectrum-g'\)/.test(uiJs) &&
    /addEventListener\('nm-theme-change', drawSpectrum\)/.test(indexHtml15));

  console.log();
  console.log('Test 16: review of v1.11.0 (2026-10-14) — R-01..R-11');
  const pctx = vm.createContext({ console, ICRP107_DATA: require(path.join(ROOT, 'data/icrp107-index.json')) });
  for (const f of ['js/nuclide-id.js', 'js/data.js', 'js/icrp107-loader.js']) {
    vm.runInContext(read(f).replace(/^const (PHYSICS|ICRP107|NUCLIDE_ID) =/m, 'var $1 ='), pctx);
  }
  await vm.runInContext('ICRP107._ensureLoaded()', pctx);
  const I = vm.runInContext('ICRP107', pctx);
  const g10 = (id, progeny) => { const c = I.calcConstants(id, { progeny }); return c ? c.gammaH10 : null; };
  const modesOf = id => (I.get(id).decay_modes || []).map(d => d.daughter);
  check('R-01: the ICRP 107 index keeps metastable daughters (Mo-99 → Tc-99m, Cs-137 → Ba-137m, Sn-113 → In-113m)',
    modesOf('Mo-99').includes('Tc-99m') && modesOf('Cs-137').includes('Ba-137m') && modesOf('Sn-113').includes('In-113m') &&
    // tools/ is not shipped in the distribution package: check the parser only in the repository
    (!fs.existsSync(path.join(ROOT, 'tools/parse-icrp107.js')) ||
      /dName\.match\(\/\^\[A-Z\]\[a-z\]\?-\\d\+\[mn\]\?\$\/\)/.test(read('tools/parse-icrp107.js'))));
  const tc = I.progeny('Mo-99').find(m => m.id === 'Tc-99m');
  check('R-01: equilibrium activity ratio is the Bateman one (Mo-99 → Tc-99m 0.965, as the curated entry)',
    tc && Math.abs(tc.fraction - 0.9654) < 5e-4);
  check('R-01: Γ with progeny — Ge-68 158 (Ga-68), Sn-113 70.1 (×3.5 the parent), Mo-99 44.9 = curated Mo-99+Tc-99m within 0.5 %',
    g10('Ge-68', false) === null && Math.abs(g10('Ge-68', true) - 157.9) < 0.2 &&
    Math.abs(g10('Sn-113', true) / g10('Sn-113', false) - 3.49) < 0.02 &&
    Math.abs(g10('Mo-99', true) / 45 - 1) < 0.005);
  check('R-01: progeny limited to T½ ≤ parent/10 and ≤ 30 d (Th-230 does not take in Ra-226; Ra-226 stops before Pb-210)',
    I.progeny('Th-230').length === 0 && I.progeny('Ra-226').some(m => m.id === 'Bi-214') && !I.progeny('Ra-226').some(m => m.id === 'Pb-210'));
  check('R-01: Dose offers include/parent-only, defaults to include and labels the result; Properties shows both Γ',
    /id="progenyMode"[\s\S]{0,200}<option value="include" selected>/.test(doseHtml) &&
    /ICRP107\.calcConstants\(id, \{ progeny: withProgeny \}\)/.test(doseHtml) && /progenyTag/.test(doseHtml) &&
    /with progeny in equilibrium · parent only:/.test(indexHtml15) && /Short-lived progeny/.test(indexHtml15));
  check('R-02: Effluent total boxes turn warning/danger above 50 %/100 % of the criterion',
    /UTILS\.exceeds\(res\.fraction_of_criterion, 1\) \? 'result-box danger'/.test(effluentHtml) && /id="s2Box"/.test(effluentHtml));
  const nuc = require(path.join(ROOT, 'data/nuclides.json')).nuclides;
  const byId = id => nuc.find(n => n.id === id);
  check("R-03: H'(0.07) of Cs-137 and Mo-99+Tc-99m is calculated (92.27, 44.15) and sourced, not a copy of H*(10)",
    byId('Cs-137').gamma_H007 === 92.27 && byId('Mo-99+Tc-99m').gamma_H007 === 44.15 &&
    /publish no H'\(0\.07\)/.test(byId('Cs-137').gamma_H007_source) && /K-air, H\*: Cornejo \(2015\); H′:/.test(indexHtml15));
  check('R-03b: Pd-103 includes Rh-103m in equilibrium (Γ 22.7 / 38.09, Cornejo 23.1 / 38.0)',
    byId('Pd-103').gamma_H10 === 22.7 && byId('Pd-103').gamma_H007 === 38.09 &&
    byId('Pd-103').chain_members.some(m => m.id === 'Rh-103m'));
  check('R-04: Ga-68 K-air has a calculation record', /^Calculated by this project/.test(byId('Ga-68').gamma_Kair_source));
  check('R-05: every curated half-life equals its source value (C-11 1221.66 s, Se-75 and Cs-137 = ICRP 107)',
    byId('C-11').half_life_s === 1221.66 &&
    ['Se-75', 'Cs-137'].every(id => Math.abs(byId(id).half_life_s / I.get(id).half_life_s - 1) < 1e-9));
  check('R-06: significant-figure formatter, Chart.js locale fixed, no raw Γ floats or 17-digit distances',
    /function fmtSig\(val, sig = 3\)/.test(read('js/utils.js')) && /Chart\.defaults\.locale = 'en-US'/.test(uiJs) &&
    /gamma_H10: sig4\(constants\.gammaH10\)/.test(doseHtml) && /d = \$\{UTILS\.num\(Number\(d_m\.toPrecision\(4\)\)\)\} m/.test(doseHtml) &&
    !/v\.toExponential\(2\)/.test(read('decay.html')));
  check('R-07: curated decay modes use β-/β+/α/EC notation, not ICRP codes',
    nuc.every(n => (n.decay_modes || []).every(m => !['B-', 'B+', 'A', 'ECB+'].includes(m.mode))));
  check('R-08/R-11: no duplicated t = 0 line in Decay; short-distance warning in the Dose result',
    /\$\{t_h > 0 \? `<br>t = \$\{UTILS\.fmtTrace\(t_h\)\} h: \$\{status\(At_Bq/.test(read('decay.html')) &&
    /const distWarning = d_m < 0\.25/.test(doseHtml));
  check('v1.12.2: Effluent and Caregiver Method collapsible (details > summary.card-title), visible marker, links open them',
    /<details id="methodDetails">\s*<summary class="card-title"><span class="ico ico-book" aria-hidden="true"><\/span> Method/.test(effluentHtml) &&
    /<details id="methodDetails">\s*<summary class="card-title"><span class="ico ico-book" aria-hidden="true"><\/span> Method/.test(caregiverHtml) &&
    /summary\.card-title::before \{\s*content: '▶'/.test(styleCss) &&
    /data-open-details="methodDetails criteriaDetails"/.test(caregiverHtml) && /a\[data-open-details\]/.test(uiJs));

  console.log();
  console.log('Test 17: distribution audit of v1.12.2 (2026-10-15) — F-01..F-08');
  {
    const uctx = vm.createContext({ document: { createElement: () => ({}) } });
    vm.runInContext(read('js/utils.js').replace('const UTILS', 'var UTILS'), uctx);
    const U = vm.runInContext('UTILS', uctx);
    check('F-03: CSV guard keeps negative numbers numeric and still neutralises formulas',
      U.csvSafe('-2.85925') === '-2.85925' && U.csvSafe('-1e-5') === '-1e-5' && U.csvSafe('=1+1') === "'=1+1" &&
      U.csvSafe('-cmd') === "'-cmd" && U.csvSafe('\t1') === "'\t1" &&
      ['caregiver.html', 'decay.html', 'dose.html', 'effluent.html', 'index.html'].every(f => /const safe = UTILS\.csvSafe\(str\);/.test(read(f)) && !/const safe = \/\^\[=/.test(read(f))));
    check('F-02: Dose report and CSV state the progeny; Cornejo only for curated entries; report header for extended entries',
      /\['Progeny in the constants', progenyText\(r\.n\)\]/.test(doseHtml) && /'Note', 'Progeny'\]/.test(doseHtml) &&
      /if \(!r\.n\._icrp107\) sources\.push\('Cornejo/.test(doseHtml) && /ICRP 107 extended index \(the curated nuclides\.json/.test(reportJs));
    check('F-04: notices and About list DDEP and Cornejo et al. (2015); LICENSING names them',
      [read('THIRD_PARTY_NOTICES.md'), read('about.html')].every(t => /DDEP \(LNHB\/CEA\) — recommended half-lives/.test(t) && /Cornejo et al\. \(2015\) — published dose-rate constants/.test(t)) &&
      /DDEP \(LNHB\/CEA\), Cornejo et al\. \(2015\)/.test(read('LICENSING.md')));
    check('F-05/F-06/F-07/F-08: IS-28 correction cited; stacked cohabitation table; references ignored; JSON precached',
      /corrected by the CSN Resolution of 11 November 2010/.test(read('docs/USER_GUIDE.md')) &&
      /class="data-table stack-on-mobile" id="rowsTable"/.test(caregiverHtml) && /\.stack-on-mobile td\[data-label\]::before/.test(styleCss) &&
      // .gitignore and tools/ do not ship in the distribution package: checked in the repository only
      (!fs.existsSync(path.join(ROOT, '.gitignore')) || (/references\/Demir\*\.pdf/.test(read('.gitignore')) && /references\/Dosis_acompanantes\*\.xlsx/.test(read('.gitignore')))) &&
      /'\.\/data\/nuclides\.json',\s*'\.\/data\/regulatory\.json',\s*'\.\/data\/caregiver\.json',\s*'\.\/data\/effluent-scenarios\.json',/.test(swJs));
    const nucs = JSON.parse(read('data/nuclides.json'));
    const pd = nucs.nuclides.find(n => n.id === 'Pd-103');
    check('F-01: database v1.4 or later with content hash; Pd-103 shielding spectrum built with its chain_members ratio',
      parseFloat(nucs.version) >= 1.4 && /^[0-9a-f]{64}$/.test(nucs.notes.content_sha256) &&
      (!fs.existsSync(path.join(ROOT, 'tools/add-shielding-spectra.js')) || /Array\.isArray\(n\.chain_members\) && n\.chain_members\.length/.test(read('tools/add-shielding-spectra.js'))) &&
      pd.shielding_spectrum.length === 16);
  }

  console.log();
  console.log('Test 18: Caregiver inverse in the three regimes fr < fn, fr = fn, fr > fn (second opinion 2026-10-15)');
  {
    const cg = (crit, during, after, extra = () => {}) => {
      const x = wbInput(); x.category = 'other'; x.manual_criterion_mSv = crit;
      x.rows = { day: { days: 0, h_during: during, d_during: 1, h_after: after, d_after: 1 }, sleep: { days: 0, h_during: 0, d_during: null, h_after: 0, d_after: null } };
      extra(x); return CG.evaluate(x);
    };
    // the reviewer's case: 12 h/d during, 1 h/d after, 6 cycles, 15 µSv/h
    const a = cg(0.3, 12, 1);
    check('fr > fn, criterion above the 0-day dose: minimum and adopted restriction 0 d, value named an upper asymptote, warning',
      relEq(a.treatment_mSv, a.inverse.doseAtAdopted_mSv) && a.inverse.minRestriction_d === 0 && a.inverse.adopted_d === 0 &&
      a.inverse.indefiniteKind === 'ceiling' && a.inverse.floor_mSv > a.treatment_mSv && a.warnings.some(w => /restricting increases the dose/.test(w)));
    const b = cg(0.1, 12, 1);
    check('fr > fn, criterion below the 0-day dose: "restriction increases" (no days proposed), dose unchanged',
      b.inverse.minRestrictionCode === 'restriction_increases' && b.inverse.minRestriction_d === null && b.inverse.adopted_d === null &&
      relEq(b.treatment_mSv, a.treatment_mSv) && /any restriction increases the dose/.test(CG.INVERSE_TEXT.restriction_increases));
    const c = cg(0.3, 12, 1, x => { x.spc_min_restriction_d = 7; });
    check('fr > fn with a product-information minimum: adopted 7 d and the note says the dose then EXCEEDS the criterion',
      c.inverse.adopted_d === 7 && c.inverse.doseAtAdopted_mSv > 0.3 && /EXCEEDS the criterion/.test(c.inverse.adoptedNote));
    const d = cg(1, 6, 6), e = cg(1, 1, 12);
    check('fr = fn: not dependent on the restriction; fr < fn: value is a floor and a positive restriction is found',
      d.inverse.indefiniteKind === 'equal' && d.inverse.minRestrictionCode === 'not_dependent' &&
      e.inverse.indefiniteKind === 'floor' && e.inverse.minRestriction_d > 0 && e.inverse.floor_mSv < e.treatment_mSv);
    check('fr > fn: the curve rises with the restriction towards the asymptote',
      (() => { const x = wbInput(); x.category = 'other'; x.manual_criterion_mSv = 0.3;
        x.rows = { day: { days: 0, h_during: 12, d_during: 1, h_after: 1, d_after: 1 }, sleep: { days: 0, h_during: 0, d_during: null, h_after: 0, d_after: null } };
        const p = CG.curve(x).points; return p.length > 2 && p.every((q, i) => i === 0 || q.dose_mSv >= p[i - 1].dose_mSv) && p[p.length - 1].dose_mSv <= a.inverse.floor_mSv * (1 + 1e-9); })());
    check('CSV of Dose and Decay name the ICRP 107 index for an extended nuclide (finding 4)',
      /n\._icrp107 \? `\$\{ICRP107\.identity\(\)\}; curated nuclides\.json v/.test(doseHtml) &&
      /n\._icrp107 && typeof ICRP107 !== 'undefined' \? `\$\{ICRP107\.identity\(\)\}/.test(read('decay.html')) &&
      /function identity\(\)/.test(read('js/icrp107-loader.js')));
    check('service worker installs from the network, not the HTTP cache (an update kept the old files)',
      /cache\.addAll\(ASSETS\.map\(\(url\) => new Request\(url, \{ cache: 'reload' \}\)\)\)/.test(swJs));
    check('page labels follow the regime (table, chart legend, report, CSV)',
      /\$\('floorLabel'\)\.textContent = indefText\(inv\)/.test(caregiverHtml) && /Upper asymptote — indefinite restriction/.test(caregiverHtml) &&
      /\[indefText\(inv\), `\$\{f3\(inv\.floor_mSv\)\} mSv`\]/.test(caregiverHtml) && /add\('inverse', indefText\(inv\)/.test(caregiverHtml));
  }

  console.log();
  console.log('Test 19: presentation review 2026-10-15 (Properties table and notes, Caregiver chart)');
  check('Properties: «Γ source» column min-width; β Emax note starts with MeV; clearance and Table B notes separated with their not-tabulated routes',
    /#nuclideTable td:last-child \{\s*min-width: 16rem;/.test(styleCss) && /'MeV — highest endpoint over all β branches, ICRP 107'/.test(indexHtml) &&
    /<strong>Clearance — Table A1<\/strong>[\s\S]*Annex III\.1\.b[\s\S]*<strong>Exemption of moderate quantities — Table B<\/strong>[\s\S]*Annex II A\.3\.a/.test(indexHtml));
  check('Caregiver chart: table case marked (point on the curve or horizontal line), validated hues, indefinite line above the curve, legend in dataset order',
    /This table — \$\{UTILS\.num\(dDay\)\} d → /.test(caregiverHtml) && /This table \(restrictions/.test(caregiverHtml) &&
    /_themeRole: 'indef', borderColor: theme\.spectrum\.X/.test(caregiverHtml) && /order: 2 \}\);/.test(caregiverHtml) &&
    /sort: \(a, b\) => a\.datasetIndex - b\.datasetIndex/.test(caregiverHtml) && /surface: token\('--white'\)/.test(uiJs));

  console.log();
  console.log('Test 20: usability and presentation review 2026-10-15 (v1.14.0)');
  {
    const pages = { index: indexHtml, decay: decayHtml, dose: doseHtml, effluent: effluentHtml, caregiver: caregiverHtml, about: aboutHtml };
    check('property-card labels are not upper-cased (β Emax read "B EMAX", μ read "Μ", keV read "KEV")',
      !/text-transform:\s*uppercase/.test(styleCss));
    check('Dose report contains the indicative limit screening it announces (none for Y-90) and prints the distance once in metres',
      /\.\.\.\(r\.isY90 \? \[\] : \[limitScreeningSection\(r\)\]\)/.test(doseHtml) &&
      /function limitScreeningSection\(r\)[\s\S]{0,900}of 20 mSv\/y \(exposed workers\)[\s\S]{0,900}of 500 mSv\/y/.test(doseHtml) &&
      /r\.distUnit === 'm' \? `\$\{UTILS\.num\(r\.distRaw\)\} m`/.test(doseHtml));
    check('no modal dialogs in the calculators: errors go to the page box with the field marked',
      ['decay', 'dose', 'effluent', 'caregiver'].every(k => !/\balert\(|\bconfirm\(/.test(noComments(pages[k])) && /id="calcError"/.test(pages[k])) &&
      /inputErr\.show\(err\.message, err\.field\)/.test(effluentHtml) && /inputErr\.show\(err\.message, err\.field\)/.test(caregiverHtml) &&
      /el\.setAttribute\('aria-invalid', 'true'\)/.test(uiJs) && /\.form-input\.is-invalid/.test(styleCss));
    check('extended ICRP 107 entries keep a visible "NOT manually validated" warning in Decay and Dose (replaces the confirm dialog)',
      /n\._icrp107\s*\? '<div[^']*>&#9888; ICRP 107 extended entry: decay data have NOT been manually validated/.test(decayHtml) &&
      /n\._icrp107\s*\? '<div[^']*>&#9888; ICRP 107 extended entry: photon emissions and dose constants are computed automatically and have NOT been manually validated/.test(doseHtml));
    check('Decay without elapsed time or target date says the values are at t = 0 (screen and report)',
      /const timeGiven = elapsedManual \|\| !!\(refDt && targetDt\)/.test(decayHtml) && /id="noTimeNote"/.test(decayHtml) &&
      /r\.timeGiven === false \? 'none entered/.test(decayHtml));
    check('Properties: table grows on wide screens with the header under the site header; bounded provenance text; no nested scroll in the spectrum table',
      /@media \(min-width: 1240px\) \{\s*#nuclideTableWrap \{ overflow: visible; max-height: none; \}\s*#nuclideTable th \{ top: var\(--site-header-h\); \}/.test(styleCss) &&
      // 3 since v1.25.2: the separate ICRP 107 search routine (4th copy) was removed
      (indexHtml.match(/<div class="src-text">/g) || []).length === 3 &&
      /<details class="spectrum-lines mt-1"/.test(indexHtml) && !/max-height:200px/.test(indexHtml) &&
      /Number\(p\.energy_keV\)\.toFixed\(1\)/.test(indexHtml));
    check('main menu has a Guide entry on every page',
      Object.values(pages).every(h => /<nav class="site-nav"[\s\S]*?<a href="about\.html"( class="active")?>Guide<\/a>\s*<\/nav>/.test(h)));
    check('icons are own CSS-mask SVGs (no emoji in card titles, buttons or the theme toggle)',
      /\.ico \{[\s\S]*?mask: var\(--ico\)/.test(styleCss) && /\.ico-moon \{ --ico: url\("data:image\/svg\+xml,/.test(styleCss) &&
      Object.values(pages).every(h => !/<span id="darkIcon">/.test(h) && !/class="card-title">&#(9881|127959|8987|128202|128138|128679|127981|127968|128214);/.test(h) &&
        !/>(📄|⬇|↺|&#128196;|&#11123;) /.test(h)) && /icon\.className = 'ico ' \+ \(isDark \? 'ico-sun' : 'ico-moon'\)/.test(uiJs));
    check('theme follows prefers-color-scheme until the user chooses (stored choice wins)',
      /matchMedia\('\(prefers-color-scheme: dark\)'\)/.test(uiJs) && /if \(stored === '1' \|\| stored === '0'\) apply\(stored === '1'\);\s*else apply\(!!\(system && system\.matches\)\);/.test(uiJs));
    check('phones: header not sticky, logo and theme button on one row; Dose results stacked with inline values',
      /@media \(max-width: 700px\) \{\s*\.site-header \{ position: static; \}/.test(styleCss) &&
      /\.site-logo \{ order: 1; flex: 1 1 auto; \}/.test(styleCss) &&
      /class="data-table stack-on-mobile stack-inline" id="resultsTable"/.test(doseHtml) && /\.stack-on-mobile\.stack-inline td \{ display: block;/.test(styleCss));
  }

  console.log();
  console.log('Test 21: decimal point or comma (2026-10-15)');
  {
    const U = utilsCtx.__UTILS;
    const P = U.parseNumber;
    // A type="number" field read "0,3" as 3 in a browser set to English and
    // "1.000,5" as 1.0005, silently: input is now text read by parseNumber.
    check('parseNumber reads a point or a comma; empty → null',
      P('0.3') === 0.3 && P('0,3') === 0.3 && P(' 12 ') === 12 && P('.5') === 0.5 && P(',5') === 0.5 &&
      P('-1') === -1 && P('1e-7') === 1e-7 && P('1,2e3') === 1200 && P('1.') === 1 && P('') === null && P('   ') === null);
    check('parseNumber rejects grouping and trailing text (NaN), never guesses',
      ['1.000,5', '1,000.5', '1 000', '3 m', 'e3', '0x10', '1..2', '1,,2', '--1', 'Infinity'].every(t => Number.isNaN(P(t))));
    U.setDecimalMode('comma');
    const commaOut = [U.fmt(6.0067), U.fmt(0.123), U.fmt(15000), U.fmtSig(6, 3), U.fmtRatio(1.04), U.toSci(1.5e-7, 2), U.num(0.3), U.dec('6.64 d'), U.inputValue(0.45)];
    const pointInCsv = U.withPoint(() => [U.fmt(6.0067), U.fmtSig(6, 3), U.num(0.3), U.dec('6.64 d')]);
    const afterCsv = U.fmt(6.0067);
    U.setDecimalMode('point');
    check('comma mode: every formatter uses the comma (6,0 · 0,12 · 1,5×10⁴ · 6,00 · 1,04 · 1,50×10⁻⁷ · 0,3 · 6,64 d · 0,45)',
      JSON.stringify(commaOut) === JSON.stringify(['6,0', '0,12', '1,5×10⁴', '6,00', '1,04', '1,50×10⁻⁷', '0,3', '6,64 d', '0,45']), JSON.stringify(commaOut));
    check('withPoint forces the point (CSV) and restores the comma afterwards',
      JSON.stringify(pointInCsv) === JSON.stringify(['6.0', '6.00', '0.3', '6.64 d']) && afterCsv === '6,0');
    check('point mode unchanged (Node default)', U.fmt(6.0067) === '6.0' && U.fmtSig(6, 3) === '6.00');
    const calcPages = { decay: decayHtml, dose: doseHtml, effluent: effluentHtml, caregiver: caregiverHtml };
    check('no type="number" field left: numeric fields are text with a decimal keyboard (.num-input)',
      Object.values(calcPages).every(h => !/type="number"/.test(h) && /class="form-input num-input"/.test(h) && /inputmode="decimal"/.test(h)));
    check('no parseFloat/Number() on a form field: every numeric field goes through UTILS.parseNumber',
      // distOf reads <select> values, written by the app itself with a point
      Object.values(calcPages).map(h => h.replace(/const distOf = [^\n]*/, '')).every(h => !/parseFloat\((?:document\.getElementById\([^)]*\)|el|txInput|volInput)\.value\)/.test(h) && !/(?<!parse)Number\((?:vialWeightText|AtgtText)\)/.test(h)) &&
      /const readNum = el => UTILS\.parseNumber\(el\.value\);/.test(caregiverHtml) && /const v = UTILS\.parseNumber\(el\.value\);/.test(effluentHtml));
    check('every CSV export runs inside UTILS.withPoint (machine-readable point)',
      /getElementById\('btnExportCsv'\)\.addEventListener\('click', \(\) => UTILS\.withPoint\(/.test(indexHtml) &&
      /getElementById\('btnExportCsv'\)\.onclick = \(\) => UTILS\.withPoint\(/.test(decayHtml) &&
      /getElementById\('btnExportDoseCsv'\)\.onclick = \(\) => UTILS\.withPoint\(/.test(doseHtml) &&
      /getElementById\('btnCsv'\)\.addEventListener\('click', \(\) => UTILS\.withPoint\(/.test(effluentHtml) &&
      /\$\('btnCsv'\)\.addEventListener\('click', \(\) => UTILS\.withPoint\(/.test(caregiverHtml));
    const allPages = [indexHtml, decayHtml, doseHtml, effluentHtml, caregiverHtml, aboutHtml];
    check('header separator button on every page; default = stored choice, else the browser language; pages redraw on nm-decimal-change',
      allPages.every(h => /id="decimalToggle"/.test(h) && /UI\.initDecimal\(\);/.test(h)) &&
      /localStorage\.getItem\('nm_decimal'\)/.test(uiJs) && /new Intl\.NumberFormat\(\)\.format\(1\.5\)\.includes\(','\)/.test(uiJs) &&
      [indexHtml, decayHtml, doseHtml, effluentHtml, caregiverHtml].every(h => /addEventListener\('nm-decimal-change'/.test(h)));
    check('Chart.js default ticks follow the separator; "1.500" gets a note saying how it was read',
      /return typeof UTILS !== 'undefined' \? UTILS\.dec\(s\) : s;/.test(uiJs) && /function numberHint\(el\)/.test(uiJs) &&
      /Read as \$\{UTILS\.num\(v\)\} \(decimal separator\)/.test(uiJs));
  }

  console.log();
  console.log('Test 22: decimal review of v1.15.0 (D-01..D-03, material selector)');
  check('D-01: "Read as" notes refreshed after fields written by the page and after a separator switch',
    /function refreshNumberHints\(\)/.test(uiJs) && /o\.textContent = UTILS\.dec\(o\.dataset\.numLabel\);\s*\}\);\s*refreshNumberHints\(\);/.test(uiJs) &&
    [effluentHtml, caregiverHtml].every(h => /function render\(\) \{[\s\S]{0,300}UI\.refreshNumberHints\(\);/.test(h)));
  check('D-02: Dose range warnings also built with the point (withPoint) and the CSV validity uses that version',
    /shieldWarningsPoint = UTILS\.withPoint\(buildMsgs\)/.test(doseHtml) && /shieldWarningsPoint: shieldWarningsPoint\.slice\(\)/.test(doseHtml) &&
    /const validity = shieldingValidity\(\{ \.\.\.lastCalcResult, shieldWarnings: lastCalcResult\.shieldWarningsPoint/.test(doseHtml));
  check('D-03: Caregiver category options rebuilt on a separator switch, keeping the selection',
    /const buildCategoryOptions = \(\) => \{/.test(caregiverHtml) && /nm-decimal-change', \(\) => \{\s*buildCategoryOptions\(\);/.test(caregiverHtml));
  check('Dose material densities follow the separator (option[data-num-label]); the HTML text keeps the point as source',
    (doseHtml.match(/<option value="(Pb|Fe|concrete_NW|concrete_LW)" data-num-label>/g) || []).length === 4);

  console.log();
  console.log('Test 23: Spanish display overlay (js/i18n.js + js/i18n-es.js)');
  {
    const i18nCtx = vm.createContext({});
    vm.runInContext(read('js/i18n-es.js') + ';this.__ES = I18N_ES;', i18nCtx);
    const ES = i18nCtx.__ES;
    const i18nJs = read('js/i18n.js');
    const pages = { index: indexHtml, decay: decayHtml, dose: doseHtml, effluent: effluentHtml, caregiver: caregiverHtml, about: aboutHtml };
    check('catalog loads: exact, scoped and anchored patterns',
      ES && typeof ES.exact === 'object' && typeof ES.scoped === 'object' && Array.isArray(ES.patterns) &&
      ES.patterns.every(([re, rep]) => Object.prototype.toString.call(re) === '[object RegExp]' &&re.source.startsWith('^') && re.source.endsWith('$') && ['string', 'function'].includes(typeof rep)));
    // Every key must exist verbatim in the sources (entities decoded, white space
    // collapsed): a changed English text leaves its Spanish entry orphaned and
    // this check fails until the catalog is updated.
    const decode = s => s
      .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
      .replace(/&nbsp;/g, ' ').replace(/&mdash;/g, '—').replace(/&ndash;/g, '–').replace(/&middot;/g, '·').replace(/&hellip;/g, '…')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&rsquo;/g, '’').replace(/&ldquo;/g, '“').replace(/&rdquo;/g, '”').replace(/&amp;/g, '&')
      .replace(/&le;/g, '≤').replace(/&ge;/g, '≥').replace(/&copy;/g, '©').replace(/&Sigma;/g, 'Σ').replace(/&lambda;/g, 'λ').replace(/&beta;/g, 'β')
      // JavaScript strings split over lines: 'abc ' +\n 'def' reads as 'abc def'
      .replace(/(['"`])\s*\+\s*\n\s*\1/g, '')
      .replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\s+/g, ' ');
    const srcFiles = [...Object.keys(pages).map(k => `${k}.html`),
      ...fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js') && !['i18n-es.js', 'chart.umd.min.js'].includes(f)).map(f => `js/${f}`),
      ...fs.readdirSync(path.join(ROOT, 'data')).filter(f => f.endsWith('.json')).map(f => `data/${f}`)];
    const corpus = srcFiles.map(f => decode(read(f))).join('\n');
    const keys = [...Object.keys(ES.exact), ...Object.values(ES.scoped).flatMap(m => Object.keys(m))];
    const orphans = keys.filter(k => !corpus.includes(k.replace(/\s+/g, ' ')));
    check(`every catalog key (${keys.length}) exists verbatim in the English sources — no orphaned translation`, orphans.length === 0, orphans.slice(0, 5).join(' | '));
    const calcFiles = ['js/physics.js', 'js/data.js', 'js/effluent.js', 'js/caregiver.js', 'js/regulatory.js', 'js/db.js', 'js/icrp107-loader.js', 'js/report.js', 'js/utils.js',
      ...fs.readdirSync(path.join(ROOT, 'data')).filter(f => /\.(json|js)$/.test(f)).map(f => `data/${f}`)];
    check('no calculation module, report builder or data file refers to the overlay',
      calcFiles.every(f => !/\bI18N/.test(read(f))));
    check('the overlay never writes a field or option value, nor reads text back for logic',
      !/\.value\s*=/.test(i18nJs) && !/\.valueAsNumber/.test(i18nJs) && /never touches field or option\s+\* VALUES/.test(i18nJs));
    check('every page: EN/ES button, catalog loaded before the engine and before ui.js, UI.initLanguage(); English by default',
      Object.values(pages).every(h => /id="langToggle"[^>]*>EN<\/button>/.test(h) &&
        /<script src="js\/i18n-es\.js"><\/script>\s*<script src="js\/i18n\.js"><\/script>\s*<script src="js\/ui\.js"><\/script>/.test(h) && /UI\.initLanguage\(\);/.test(h)) &&
      /if \(stored === 'es'\) setLang\('es'\);/.test(i18nJs) && /'\.\/js\/i18n\.js',\s*'\.\/js\/i18n-es\.js'/.test(read('sw.js')));
    check('About loads utils.js (its decimal button did nothing without it)', /<script src="js\/utils\.js"><\/script>/.test(aboutHtml));
    // Spanish guide: a hand-maintained parallel of docs/USER_GUIDE.md, generated
    // into its own hidden article; licences stay in English (translate="no")
    const outline = md => (md.match(/^#{1,3} .*$/gm) || []).map(h => h.match(/^#+/)[0].length + (/^### \d\./.test(h) ? h.match(/\d\./)[0] : ''));
    const guideEs = fs.existsSync(path.join(ROOT, 'docs/USER_GUIDE.es.md')) ? read('docs/USER_GUIDE.es.md') : '';
    check('Spanish guide has the same section outline as docs/USER_GUIDE.md (update both together)',
      guideEs !== '' && JSON.stringify(outline(guideEs)) === JSON.stringify(outline(read('docs/USER_GUIDE.md'))));
    check('About: Spanish guide article hidden by default, English one shown; licences and notices not translated',
      /<article class="card about-content" id="user-guide-es" data-lang-only="es" lang="es" translate="no" hidden>/.test(aboutHtml) &&
      /<article class="card about-content" id="user-guide" data-lang-only="en">/.test(aboutHtml) &&
      /id="licences" translate="no"/.test(aboutHtml) && /id="third-party-notices" translate="no"/.test(aboutHtml) &&
      /data-href-es="#guia-calidad-de-los-datos-y-limitaciones"/.test(aboutHtml) && aboutHtml.includes('id="guia-calidad-de-los-datos-y-limitaciones"') &&
      /data-href-es="#guia-referencias"/.test(aboutHtml) && aboutHtml.includes('id="guia-referencias"'));
  }

  console.log();
  console.log('Test 24: caregiver — preset spread and cohabitation scenarios of the Forum (Table 3.B 1)');
  {
    // Spread: the statistic is named and the values are the ones checked on the page images of the sources
    check('every kinetics preset carries its published spread (statistic named) or none; no SD for the fixed Forum values',
      cgData.kinetic_presets.every(p => Array.isArray(p.spread) && p.spread.every(s => s.statistic && s.parameter && s.text.length > 40)) &&
      cgData.kinetic_presets.filter(p => p.key.startsWith('i131')).every(p => p.spread.length === 0) && /single fixed value/.test(cgData.kinetic_presets_no_spread));
    const spreadOf = key => cgData.kinetic_presets.find(p => p.key === key).spread.map(s => s.text).join(' ');
    check('Kurth 2018: SD of the 48 h half-life is 15.8 h (Table 3); the 9.6 h of the abstract is flagged as the 72 h column',
      /40\.5 ± 15\.8 h \(mean ± SD\)/.test(spreadOf('psma_workbook')) && /9\.6 h is the SD of the 72 h column/.test(spreadOf('psma_workbook')) &&
      /15 ± 4 µSv\/h at 6 h and 7 ± 2 µSv\/h at 24 h/.test(spreadOf('psma_workbook')));
    check('Monserrat 2023: medians with (minimum, Q1, Q3, maximum), never presented as SD',
      /25 \(12, 21, 36, 92\) h/.test(spreadOf('dotatate_monserrat')) && /58 \(35, 47, 67, 119\) h/.test(spreadOf('dotatate_monserrat')) &&
      /5\.4 \(2\.4, 3\.7, 6\.5, 19\.5\) µSv\/h/.test(spreadOf('dotatate_monserrat')) &&
      cgData.kinetic_presets.find(p => p.key === 'dotatate_monserrat').spread.every(s => !/SD/.test(s.statistic)));
    check('the workbook «high» case is mean + 2 SD of Demir: 18 h · ln 2 / ln(23/11) = 16.9 h (reference case 3)',
      Math.abs(18 * Math.LN2 / Math.log(23 / 11) - 16.9) < 0.05 && cgData.reference_cases.cases[2].T_fast_h === 16.9 && cgData.reference_cases.cases[2].rate === 15 + 2 * 4);

    // Scenarios
    const SC = cgData.cohabitation_scenarios;
    const F = ['h_during', 'd_during', 'h_after', 'd_after'];
    check('8 scenarios of Table 3.B 1 and its co-worker paragraph; the default is the partner and equals the default table',
      SC.map(s => s.key).join() === 'partner,child_lt1,child_1_2,child_2_5,child_5_11,child_gt11,coworker,work_children' &&
      cgData.defaults.scenario === 'partner' &&
      ['day', 'sleep'].every(k => F.every(f => SC[0].rows[k][f] === cgData.defaults.rows[k][f])));
    check('every scenario: proposed category among those it accepts, all categories exist, hours ≤ 24 h/d, a distance exactly when there are hours',
      SC.every(s => s.categories_ok.includes(s.category) && s.categories_ok.every(c => cgData.categories.some(q => q.key === c)) &&
        ['h_during', 'h_after'].every(h => s.rows.day[h] + s.rows.sleep[h] <= 24) &&
        ['day', 'sleep'].every(k => ['during', 'after'].every(w => (s.rows[k][`h_${w}`] > 0) === (s.rows[k][`d_${w}`] !== null)))));
    check('children of any age: the child scenarios propose and accept only the public criterion (1 mSv)',
      SC.filter(s => s.key.startsWith('child_')).length === 5 &&
      SC.filter(s => s.key.startsWith('child_')).every(s => s.category === 'public' && s.categories_ok.join() === 'public') &&
      SC.find(s => s.key === 'work_children').categories_ok.includes('public'));
    check('every scenario distance is listed by the approximate I-131 and Lu-177 profiles',
      SC.every(s => ['day', 'sleep'].every(k => [s.rows[k].d_during, s.rows[k].d_after].every(d => d === null ||
        ['i131_approx', 'lu177_approx'].every(pr => cgData.profiles[pr].points.some(p => p.distance_m === d))))));
    // Foro Tables 3.B 3 (Tef 3 d) and 3.B 4 (Tef 5 d), columns > 11, 5–11, 2–5, 1–2, < 1 years, general work, work with children
    const foroT = {
      i131_ablation: { 5: [0,0,0,0,0,0,0], 10: [0,0,0,0,0,0,2], 15: [0,0,0,0,1,1,4], 20: [0,0,0,1,2,1,4], 25: [0,0,1,2,3,2,5], 30: [0,0,2,3,3,3,6], 35: [0,1,2,3,4,3,6], 40: [1,1,3,4,4,3,7] },
      i131_metastases: { 5: [0,0,0,0,0,0,3], 10: [0,0,0,1,2,1,6], 15: [0,0,2,4,4,3,8], 20: [0,1,3,5,6,5,10], 25: [2,2,5,7,7,6,11], 30: [3,4,6,8,9,7,12], 35: [4,5,7,9,10,8,13], 40: [5,6,9,10,10,8,13] },
    };
    const cols = [['child_gt11', 1], ['child_5_11', 1], ['child_2_5', 1], ['child_1_2', 1], ['child_lt1', 1], ['coworker', 0.3], ['work_children', 0.3]];
    const differing = cols.map(([key, RD], c) => {
      const s = SC.find(q => q.key === key);
      let n = 0;
      for (const [pk, tab] of Object.entries(foroT)) {
        const p = cgData.kinetic_presets.find(q => q.key === pk);
        for (const [rate, row] of Object.entries(tab)) {
          const x = wbInput();
          Object.assign(x, { rate_1m_uSv_h: +rate, fast_end_h: 0, T_fast_h: null, T_slow_h: p.T_slow_h, cycles: 1,
            profile: 'i131_approx', radiopharmaceutical: 'I-131', category: 'other', manual_criterion_mSv: RD, scenario: key });
          for (const k of ['day', 'sleep']) for (const f of F) x.rows[k][f] = s.rows[k][f];
          const inv = CG.evaluate(x).inverse;
          if (Math.round(inv.minRestriction_d) !== row[c]) n++;
        }
      }
      return n;
    });
    check('Table 3.B 1 reproduces the Forum tables with no discrepancy: children < 1, 2–5, 5–11 years (1 mSv) and general work (0.3 mSv)',
      [differing[1], differing[2], differing[4], differing[5]].every(n => n === 0), JSON.stringify(differing));
    check('the columns not reproducible as printed stay as documented: > 11 years 2, 1–2 years 8, work with children 1 cell (of 16)',
      differing[0] === 2 && differing[3] === 8 && differing[6] === 1 && /2 cells differ with 1 mSv/.test(cgData.cohabitation_method.reproduction) &&
      /1–2 years \(8 cells\)/.test(cgData.cohabitation_method.reproduction) && /work with children \(1 cell/.test(cgData.cohabitation_method.reproduction), JSON.stringify(differing));

    // Engine: category coherence is a warning; the manual criterion is never questioned
    const withScenario = (key, category) => { const x = wbInput(); const s = SC.find(q => q.key === key);
      for (const k of ['day', 'sleep']) for (const f of F) x.rows[k][f] = s.rows[k][f];
      Object.assign(x, { scenario: key, category, manual_criterion_mSv: 2 }); return CG.evaluate(x); };
    const mismatch = r => r.warnings.some(w => /is not the one adopted in this application/.test(w));
    check('category coherence: warning for a child with the carer category, none for public, «other» or the free scenario; the dose does not change',
      mismatch(withScenario('child_2_5', 'carer_le60')) && !mismatch(withScenario('child_2_5', 'public')) && !mismatch(withScenario('child_2_5', 'other')) &&
      withScenario('child_2_5', 'carer_le60').ready && withScenario('child_2_5', 'carer_le60').treatment_mSv === withScenario('child_2_5', 'public').treatment_mSv &&
      !mismatch((() => { const x = wbInput(); x.scenario = 'free'; x.category = 'coworker'; return CG.evaluate(x); })()));
    check('a row error names the row as the page shows it (scenario row name), and the module default stays «Day-time»',
      (() => { const x = wbInput(); x.rows.day.label = 'Contact'; x.rows.day.h_after = null; return /^Contact: missing days or hours$/.test(CG.evaluate(x).status); })() &&
      (() => { const x = wbInput(); x.rows.day.h_after = null; return /^Day-time: missing days or hours$/.test(CG.evaluate(x).status); })());
    check('caregiver page: scenario selector with a free option, scenario fields only (never the days), manual edits switch to the free scenario',
      /<select class="form-select" id="scenario"/.test(caregiverHtml) && /const SCENARIO_FIELDS = \['h_during', 'd_during', 'h_after', 'd_after'\]/.test(caregiverHtml) &&
      /\$\('scenario'\)\.value = match \? match\.key : 'free'/.test(caregiverHtml) && /<option value="free">/.test(caregiverHtml) &&
      /id="cohabitationDetails"/.test(caregiverHtml) && /`scenario=\$\{input\.scenario\}`/.test(caregiverHtml));
  }

  console.log();
  console.log('Test 25: caregiver — restriction days empty by default (v1.17.1)');
  {
    const d0 = CG.defaultInput();
    const r0 = CG.evaluate(d0);
    const wb = CG.evaluate(wbInput());
    check('the defaults leave the restriction days empty in both rows (no value that looks recommended)',
      cgData.defaults.rows.day.days === null && cgData.defaults.rows.sleep.days === null);
    check('without days: warning status, no table dose, no maximum rate; minimum 2.92 d → adopted 3 d and the indefinite-restriction dose as with days',
      !r0.ready && r0.tableReady && r0.noDays && /^Restriction days not entered/.test(r0.status) &&
      r0.perCycle_mSv === null && r0.treatment_mSv === null && r0.inverse.maxRate_uSv_h === null &&
      r0.inverse.minRestriction_d === wb.inverse.minRestriction_d && Math.abs(r0.inverse.minRestriction_d - 2.92) < 0.005 &&
      r0.inverse.adopted_d === 3 && r0.inverse.floor_mSv === wb.inverse.floor_mSv && r0.inverse.doseAtAdopted_mSv === wb.inverse.doseAtAdopted_mSv &&
      /not entered/.test(r0.inverse.adoptedNote));
    check('without days the curve is drawn and the self-check covers the inverse calculation',
      CG.curve(d0).points.length === cgData.curve_days.length && (() => { const s = CG.selfCheck(d0);
        return s.ok && s.items.some(i => /minimum restriction/.test(i.label)) && !s.items.some(i => /Direct calculation/.test(i.label)); })());
    check('applying the adopted restriction gives the workbook case exactly (0.488 / 2.93 mSv, 15.4 µSv/h)',
      (() => { const x = CG.defaultInput(); x.rows.day.days = x.rows.sleep.days = r0.inverse.adopted_d; const r = CG.evaluate(x);
        return r.ready && r.treatment_mSv === wb.treatment_mSv && Math.abs(r.perCycle_mSv - 0.488) < 5e-4 && Math.abs(r.inverse.maxRate_uSv_h - 15.4) < 0.05; })());
    check('days in one row only: an error of the other row, as before',
      (() => { const x = CG.defaultInput(); x.rows.day.days = 3; const r = CG.evaluate(x); return !r.tableReady && /^Sleeping: missing days or hours$/.test(r.status); })());
    check('table B: first column «Row»; under it only the input rules; the calculation assumptions live in Method › Assumptions',
      /<th>Row<\/th>/.test(caregiverHtml) && !/<th>Contact<\/th>/.test(caregiverHtml) && !/sleeping is not counted as day-time/.test(caregiverHtml) &&
      cgData.assumptions.some(a => /counted from discharge.*annual compliance/.test(a)) && cgData.assumptions.some(a => /integrated to infinity/.test(a)));
    check('without days the 24 h/d check uses the schedule after the restriction (the one sure to apply)',
      (() => { const x = CG.defaultInput(); x.rows.day.h_after = 20; return /exceeds 24 hours/.test(CG.evaluate(x).status); })());
  }

  console.log();
  console.log('Test 26: external audit 2026-10-22 (A-01..A-05)');
  {
    // A-03: empty days must not block a valid 0-day answer. Case of the audit:
    // 2 µSv/h, criterion 3 mSv, 6 cycles; row 1 20 h/d at 1 m during, 0 after; row 2 8 h/d at 1 m during, 8 h/d at 0.1 m after
    const a03 = (days, rate = 2) => { const x = CG.defaultInput(); x.rate_1m_uSv_h = rate;
      Object.assign(x.rows.day, { days, h_during: 20, d_during: 1, h_after: 0, d_after: null });
      Object.assign(x.rows.sleep, { days, h_during: 8, d_during: 1, h_after: 8, d_after: 0.1 }); return x; };
    const e = CG.evaluate(a03(null)), z = CG.evaluate(a03(0));
    // By hand: I∞ = 2 µSv/h·[(1 − e^(−λf·18 h))/λf + e^(−λf·18 h)/λs], λf = ln2/16.4 h, λs = ln2/40.5 h; D(0) = 6·(8/24·6.25)·I∞
    const lf = Math.LN2 / 16.4, ls = Math.LN2 / 40.5, Iinf = 2 * ((1 - Math.exp(-lf * 18)) / lf + Math.exp(-lf * 18) / ls);
    check('A-03: with empty days the 28 h/d «during» schedule no longer blocks the answer: minimum and adopted 0 d, as with 0 d entered',
      e.tableReady && e.inverse.minRestriction_d === 0 && e.inverse.adopted_d === 0 && z.inverse.adopted_d === 0 &&
      Math.abs(Iinf - 79.8159) < 5e-4 && Math.abs(z.treatment_mSv - 6 * (8 / 24 * 6.25) * Iinf / 1000) < 1e-9 && Math.abs(z.treatment_mSv - 0.997698) < 1e-6);
    check('A-03: when 0 d does not meet the criterion, a positive common restriction with that schedule is «not applicable» (> 24 h/d); with 3 d entered the table itself is rejected',
      CG.evaluate(a03(null, 20)).inverse.minRestrictionCode === 'infeasible_common' && /exceeds 24 hours/.test(CG.evaluate(a03(3, 20)).status));
    // A-02: every answer of the inverse calculation is checked; nothing checked is never OK
    const mk = (rate, rows) => { const x = CG.defaultInput(); x.rate_1m_uSv_h = rate; for (const [k, r] of Object.entries(rows)) Object.assign(x.rows[k], r); return x; };
    const equal = { day: { h_during: 6, d_during: 1, h_after: 6, d_after: 1 }, sleep: { h_during: 0, d_during: null, h_after: 0, d_after: null } };
    const more = { day: { h_during: 8, d_during: 0.1, h_after: 6, d_after: 1 }, sleep: { h_during: 0, d_during: null, h_after: 0, d_after: null } };
    const cases = { positive: mk(15, {}), zero: mk(1, {}), not_dependent: mk(15, equal), unattainable: mk(60, equal),
      unattainable_reduce: mk(60, {}), restriction_increases: mk(60, more) };
    const got = Object.fromEntries(Object.entries(cases).map(([n, x]) => { const r = CG.evaluate(x), s = CG.selfCheck(x);
      return [n, { code: r.inverse.minRestrictionCode || (r.inverse.minRestriction_d === 0 ? 'zero' : 'positive'), ok: s.ok, checked: s.items.some(i => /Inverse calculation: minimum/.test(i.label)) }]; }));
    check('A-02: every branch of the inverse calculation (positive, 0 d, not dependent, unattainable ×2, restriction increases) has its own independent check, and all pass without days',
      Object.entries(got).every(([n, g]) => g.code === n && g.ok && g.checked), JSON.stringify(got));
    check('A-02: with no current result to verify the self-check is «not checked», not OK; a missing criterion is named in the status',
      (() => { const x = CG.defaultInput(); x.category = 'other'; x.manual_criterion_mSv = null; const s = CG.selfCheck(x), r = CG.evaluate(x);
        return s.currentOk === null && s.ok === false && s.referencesOk && /criterion is missing/.test(r.status); })() &&
      /current case not checked \(no current result to verify\)/.test(caregiverHtml) && !/inputs rejected/.test(caregiverHtml));
    check('A-02: the independent check detects a wrong inverse answer (the minimum restriction shifted by 0.1 d)',
      (() => { const x = cases.positive; const r = CG.evaluate(x); const N = x.cycles;
        const m = CG._internal.hourModel(x.rate_1m_uSv_h, x.discharge_h, x.fast_end_h, x.T_fast_h, x.T_slow_h);
        const d = N * (r.fr * m.T + (r.fn - r.fr) * m.U((r.inverse.minRestriction_d + 0.1) * 24)) / 1000;
        return Math.abs(d - r.criterion.value) > 1e-6 * r.criterion.value; })());
    // A-01: the row doses outside the result block are cleared on an input error
    check('A-01: an input error clears the row doses of the cohabitation table (they are outside the result block)',
      /inputErr\.show\(err\.message, err\.field\);\s*\$\('resultBlock'\)\.classList\.add\('hidden'\);[\s\S]{0,200}for \(const \[k\] of ROWS\) \$\(`\$\{k\}_dose`\)\.textContent = '—';/.test(caregiverHtml));
    // A-04: the warning names the application's choice, not the Forum
    check('A-04: the category warning speaks of the category adopted in the application, not of the Forum',
      /is not the one adopted in this application for the scenario/.test(caregiverJs) && !/is not the one the Forum assigns/.test(read('js/caregiver.js')));
    // A-05: acceptance sheet matches the live recalculation and counts its B checks
    const acc = read('docs/ACCEPTANCE_TEST.md');
    const nB = (acc.match(/^\| B\d+ \|/gm) || []).length;
    check(`A-05: acceptance sheet without the old «recalculate» notice, invalid input hides the results, B denominator = ${nB}`,
      !/Inputs changed — recalculate/.test(acc) && /resultados ocultos/.test(acc) && acc.includes(`| Comprobaciones B superadas | ____ / ${nB} |`));
  }

  console.log();
  console.log('Test 27: caregiver — bounds of the daily-average occupancy (v1.18.0; audit A-06, A-07 in v1.18.1)');
  {
    const I = CG._internal;
    const mono = T => I.occupancyBounds(I.kinetics({ rate_1m_uSv_h: 10, discharge_h: 6, fast_end_h: 0, T_fast_h: null, T_slow_h: T }),
      [{ until_s: Infinity, f: 1 }]);
    const exact = T => { const x = 24 * Math.LN2 / T; return [x * Math.exp(-x) / (1 - Math.exp(-x)), x / (1 - Math.exp(-x))]; };
    check('one exponential: bounds = x·e^−x/(1 − e^−x) and x/(1 − e^−x), x = λ·24 h (Lu-177 physical 159.53 h → ×1.053; 85.7 h → ×1.100)',
      [159.53, 85.7, 40.5, 21.7].every(T => { const b = mono(T), [lo, hi] = exact(T);
        return Math.abs(b.kMin - lo) < 1e-12 && Math.abs(b.kMax - hi) < 1e-12; }) &&
      mono(159.53).kMax.toFixed(3) === '1.053' && mono(85.7).kMax.toFixed(3) === '1.100');
    // Default kinetics (PSMA 16.4 / 40.5 h, discharge 6 h, fast phase to 24 h), no restriction:
    // brute force over the 24 h intervals, independent of the closed-form tail
    const z = (() => { const x = CG.defaultInput(); x.rows.day.days = 0; x.rows.sleep.days = 0; return CG.evaluate(x); })();
    const brute = (() => { const k = z.kinetics, H = t => (t < k.tr ? k.A * Math.exp(-k.lf * t) : k.A * Math.exp(-k.lf * k.tr - k.ls * (t - k.tr)));
      let hi = 0, lo = 0; for (let n = 0; n < 2000; n++) { hi += H(n * 86400); lo += H((n + 1) * 86400); }
      return [lo * 86400 / k.Iinf, hi * 86400 / k.Iinf]; })();
    check(`default kinetics without restriction: ×${z.occupancy.kMin.toFixed(3)} to ×${z.occupancy.kMax.toFixed(3)} (expected 0.753 / 1.354), equal to the brute-force sum`,
      z.occupancy.basis === 'table' && z.occupancy.kMin.toFixed(3) === '0.753' && z.occupancy.kMax.toFixed(3) === '1.354' &&
      Math.abs(z.occupancy.kMin - brute[0]) < 1e-9 && Math.abs(z.occupancy.kMax - brute[1]) < 1e-9);
    // With a restriction the bounds use the time-weighted factor of each interval; the
    // daily-average dose they are referred to is the table dose itself
    const w = CG.evaluate(wbInput());
    const segs = [{ until_s: 3 * 86400, f: w.fr }, { until_s: Infinity, f: w.fn }];
    const b = I.occupancyBounds(w.kinetics, segs);
    check('workbook case (3 d): bounds bracket the table dose, the dose itself is unchanged (port to 1e-9)',
      w.occupancy && w.occupancy.kMin < 1 && w.occupancy.kMax > 1 && Math.abs(w.occupancy.kMax - b.kMax) < 1e-12 &&
      Math.abs(w.occupancy.low_mSv - w.occupancy.kMin * w.treatment_mSv) < 1e-12 &&
      Math.abs(w.treatment_mSv - CG.evaluate(wbInput()).treatment_mSv) < 1e-12);
    // Explicit timetables, independent of h/24 (audit 2026-10-22, A-06): in every 24 h
    // interval each row's hours are one block, placed at the start, at the end or at
    // random; the dose is the exact integral of the rate over the blocks
    const blockDose = (x, r, place) => {
      const k = r.kinetics, J = (a, b) => CG._internal.integralAfter(k, a) - CG._internal.integralAfter(k, b);
      let D = 0;
      for (let n = 0; n < 400; n++) {
        const t0 = n * 86400;
        const blocks = ['day', 'sleep'].map(key => { const row = x.rows[key], o = r.rows[key], during = n < row.days;
          return { h: (during ? row.h_during : row.h_after) * 3600, f: during ? o.fDuring : o.fAfter }; }).filter(b => b.h > 0);
        const used = blocks.reduce((s, b) => s + b.h, 0);
        let s = place === 'start' ? t0 : place === 'end' ? t0 + 86400 - used : t0 + Math.random() * (86400 - used);
        for (const b of blocks) { D += b.f * J(s, s + b.h); s += b.h; }
      }
      return D * x.cycles * 1000;
    };
    const d2 = (() => { const x = wbInput(); x.rows.day.days = 2; x.rows.sleep.days = 4;
      Object.assign(x.rows.sleep, { h_during: 8, d_during: 1, h_after: 8, d_after: 0.1 }); return x; })();
    const r2 = CG.evaluate(d2);
    const sched = ['start', 'end', 'random', 'random', 'random'].map(p => blockDose(d2, r2, p));
    check(`explicit block timetables (restrictions 2 d / 4 d) lie within the bounds: ${sched.map(v => v.toFixed(3)).join(', ')} in [${r2.occupancy.low_mSv.toFixed(3)}, ${r2.occupancy.high_mSv.toFixed(3)}] mSv`,
      sched.every(v => v >= r2.occupancy.low_mSv && v <= r2.occupancy.high_mSv) && sched[0] > r2.treatment_mSv && sched[1] < r2.treatment_mSv);
    // A-06: a restriction that changes the contact and ends inside an interval gives no bounds
    const a06 = (() => { const x = CG.defaultInput(); Object.assign(x, { rate_1m_uSv_h: 15, fast_end_h: 0, T_slow_h: 40.5, cycles: 1 });
      Object.assign(x.rows.day, { days: 1.5, h_during: 8, d_during: 1, h_after: 0, d_after: null });
      Object.assign(x.rows.sleep, { days: 1.5, h_during: 0, d_during: null, h_after: 0, d_after: null }); return CG.evaluate(x); })();
    const same = (() => { const x = wbInput(); x.rows.day.days = 1.5; return CG.evaluate(x); })();   // the day row keeps its contact
    check('A-06: 1.5 d with a change of contact → bounds not available, reason given; 1.5 d in a row whose contact does not change → bounds given',
      a06.ready && a06.occupancy === null && /whole number of days/.test(a06.occupancyNote) && same.occupancy && same.occupancyNote === '');
    // A-07: the cost does not grow with the days (geometric sums)
    const big = (() => { const x = wbInput(); x.rows.day.days = 1e12; x.rows.sleep.days = 1e12; x.fast_end_h = 1e9; return x; })();
    const t0 = Date.now(), rb = CG.evaluate(big), ms = Date.now() - t0;
    check(`A-07: restrictions of 1e12 d and a fast phase of 1e9 h evaluate in ${ms} ms (< 200 ms)`, ms < 200 && rb.ready);
    // Days empty: the bounds refer to the dose with the adopted restriction
    const e = CG.evaluate(CG.defaultInput());
    check('days empty: bounds of the dose with the adopted restriction',
      e.occupancy && e.occupancy.basis === 'adopted' && Math.abs(e.occupancy.low_mSv - e.occupancy.kMin * e.inverse.doseAtAdopted_mSv) < 1e-12);
    check('page: bounds line, method formula, report row and CSV rows; Spanish entries present',
      /id="occupancyValue"/.test(caregiverHtml) && caregiverHtml.includes('Daily-average occupancy bounds (informative)') &&
      caregiverHtml.includes("['Daily-average occupancy bounds of the treatment dose'") &&
      caregiverHtml.includes("add('occupancy', 'Treatment dose, upper bound for any timetable'") &&
      read('js/i18n-es.js').includes('Daily-average occupancy bounds of the treatment dose'));
  }

  console.log('Test 28: screen-text review 2026-10-30 (repeated texts removed, warnings kept once)');
  {
    const effJson = JSON.parse(read('data/effluent-scenarios.json'));
    check('Decay and Dose no longer say «Results update as you type» (the Guide says it)',
      !/Results update as you type/.test(decayHtml) && !/Results update as you type/.test(doseHtml));
    check('Dose: no Notes column (Γ is in the summary line); the shielding methods sit inside Shielding details',
      !/<th>Notes<\/th>/.test(doseHtml) && !/data-label="Constant"/.test(doseHtml) &&
      doseHtml.indexOf('<summary>Shielding methods available</summary>') > doseHtml.indexOf('id="shieldingInfo"') &&
      doseHtml.indexOf('<summary>Shielding methods available</summary>') < doseHtml.indexOf('id="chartTitle"') &&
      /may underestimate the skin dose of low-energy emitters\)<\/span>/.test(doseHtml));
    // v1.20.1: the source-term warnings head the collapsible sources; each nuclide has its ⓘ (amber for I-131)
    check('Effluent: source-term warnings head «Sources and assumptions»; per-nuclide ⓘ; tank status empty without tanks',
      !/id="sourceWarnings"/.test(effluentHtml) && /nd\.source_term\.activity_warning \|\| nd\.s2_note\)\.map/.test(effluentHtml) &&
      /const nuclideTip = st =>/.test(effluentHtml) && /hint-tip in-cell\$\{st\.activity_warning \? ' warn' : ''\}/.test(effluentHtml) &&
      !/No included nuclide is controlled in decay tanks/.test(effluentHtml));
    check('Effluent: hidden hints name existing parameters; the data file and the report keep every hint and the full Scenario 1 note',
      [...effluentHtml.match(/HIDDEN_HINTS = new Set\(\[([^\]]+)\]/)[1].matchAll(/'(\w+)\.(\w+)'/g)].every(([, s, k]) => effJson.parameters[s] && effJson.parameters[s][k] && effJson.parameters[s][k].hint) &&
      /data\.scenario1_geometry\.note,/.test(effluentHtml) && /id="s1GeomNote"/.test(effluentHtml));
    check('Effluent: intermediate columns (DF, concentrations, FD) hidden by default and shown with a pressed-state button',
      (effluentHtml.match(/<th class="[^"]*\bcol-int"/g) || []).length === 8 && (effluentHtml.match(/class="num col-int"/g) || []).length === 8 &&
      /id="btnIntermediate" type="button" aria-pressed="false"/.test(effluentHtml) &&
      /\.col-int \{ display: none; \}/.test(read('css/style.css')) && /\.show-intermediate \.col-int \{ display: table-cell; \}/.test(read('css/style.css')));
    check('Caregiver: the full inverse note stays in the report; the screen keeps the meaning of «Unattainable»',
      /notes: \[data\.inverse_note,/.test(caregiverHtml) && /"Unattainable" = the criterion is not met however long the restriction lasts: reduce contact during the restriction or the rate at discharge/.test(caregiverHtml) &&
      !/Not used \(only for «Other criterion»\)/.test(caregiverHtml));
  }

  console.log('Test 29: distributable texts name no institution and no internal document (v1.19.1)');
  {
    // Shown texts must suit any professional: no «department», no case-file or internal report codes
    const files = ['index.html', 'decay.html', 'dose.html', 'effluent.html', 'caregiver.html', 'about.html', 'README.md', 'THIRD_PARTY_NOTICES.md',
      'docs/USER_GUIDE.md', 'docs/USER_GUIDE.es.md', 'docs/ACCEPTANCE_TEST.md', 'docs/I18N_GLOSSARY_ES.md',
      ...fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js') && f !== 'chart.umd.min.js').map(f => `js/${f}`),
      ...fs.readdirSync(path.join(ROOT, 'data')).filter(f => /\.(json|js)$/.test(f)).map(f => `data/${f}`)]
      .filter(f => fs.existsSync(path.join(ROOT, f)));
    const BAD = [/\bdepartment\b/i, /(?:por el|del|decisión del) servicio\b/, /IRA-xxxx/, /author's organisation/, /plants reviewed/,
      /P20P21|INF-I131|DEV-0\d/, /approved 20\d\d/];
    const hits = files.flatMap(f => BAD.filter(re => re.test(read(f))).map(re => `${f}: ${re.source}`));
    check(`no institutional or internal-document wording in ${files.length} distributable files`, hits.length === 0, hits.slice(0, 5).join(' | '));
    check('caregiver: criteria «adopted in this application»; PHITS reports named by date, version by SHA-256 only in the report and the CSV',
      /evaluation criteria adopted in this application<\/strong>/.test(caregiverHtml) &&
      !/reportRef/.test(effluentHtml) && /'k_report_SHA256_12'/.test(effluentHtml) && /SHA-256 \$\{shaOf\(nd\.k_ext\.s2\.report_file\)\}/.test(effluentHtml));
  }

  console.log('Test 30: authorship and ⓘ field help (v1.20.0)');
  {
    const AUTHOR = 'José Ramón Sendón del Río';
    const shown = ['index.html', 'decay.html', 'dose.html', 'effluent.html', 'caregiver.html', 'about.html'];
    check('the author is named in LICENSE, LICENSING, the notices, the README, the guides, every page footer and the report header',
      ['LICENSE', 'LICENSING.md', 'THIRD_PARTY_NOTICES.md', 'README.md', 'docs/USER_GUIDE.md', 'docs/USER_GUIDE.es.md', ...shown].every(f => read(f).includes(AUTHOR)) &&
      !/Ramon Sendon/.test(shown.map(read).join('')) && /APP_AUTHOR = 'José Ramón Sendón del Río'/.test(read('js/utils.js')) &&
      /<tr><td>Author<\/td>/.test(read('js/report.js')));
    const eff = JSON.parse(read('data/effluent-scenarios.json'));
    const phits = [eff.coefficient_notes.k_s1, ...eff.nuclides.flatMap(n => [n.k_ext.s1.source, n.k_ext.s2 && n.k_ext.s2.source]).filter(Boolean), ...eff.references.filter(r => /PHITS/.test(r))];
    check('every PHITS coefficient source names its author; no unnamed «Own PHITS» left',
      phits.length >= 10 && phits.every(t => t.includes(AUTHOR)) && !/Own PHITS|own PHITS/.test(JSON.stringify(eff)) && !/own PHITS/.test(effluentHtml));
    check('every data file carries its author or compiler',
      JSON.parse(read('data/nuclides.json')).notes.author.includes(AUTHOR) && JSON.parse(read('data/regulatory.json')).meta.author.name === AUTHOR &&
      JSON.parse(read('data/caregiver.json')).meta.author.name === AUTHOR && eff.meta.author.name === AUTHOR &&
      /"compiled_by": "José Ramón Sendón del Río/.test(read('data/icrp107-index.json')) &&
      (!hasTools || (/author: \{ name: 'José Ramón Sendón del Río'/.test(read('tools/build-regulatory-data.js')) && /compiled_by: 'José Ramón Sendón del Río/.test(read('tools/parse-icrp107.js')))));
    const tips = [decayHtml, doseHtml, effluentHtml, caregiverHtml].join('\n').match(/<span class="hint-tip" tabindex="0" role="img" aria-label="([^"]*)" data-tooltip="([^"]*)">/g) || [];
    check(`ⓘ field help: ${tips.length} static icons with the same text in aria-label and data-tooltip; the old visible hints are gone`,
      tips.length >= 9 && tips.every(t => { const m = /aria-label="([^"]*)" data-tooltip="([^"]*)"/.exec(t); return m[1] === m[2] && m[1].length > 5; }) &&
      !/<div class="form-hint">When filled, this value is used/.test(decayHtml) && !/id="patientTxHint"/.test(doseHtml) && !/id="facilityHint"/.test(effluentHtml) &&
      /function hintTip\(text\)/.test(read('js/ui.js')) && /UI\.hintTip\(/.test(effluentHtml) && /\.hint-tip::after \{/.test(read('css/style.css')) &&
      !/<th[^>]* title="/.test(effluentHtml) && !/\balert\(/.test(read('index.html')));
  }

  console.log('Test 31: second screen-text review (v1.20.1)');
  {
    const cg = JSON.parse(read('data/caregiver.json'));
    check('Dose: the point-source note only below 0.25 m; the limits cited once, in the comparison box',
      /<div class="form-hint" id="distHint"><\/div>/.test(doseHtml) && !/Limits: RD 1029\/2022 art\. 11/.test(doseHtml) &&
      /compared with the annual limits of RD 1029\/2022 \(arts\. 11 and 15\)/.test(doseHtml));
    check('Effluent: one-line warning; «never added together» by the totals and in Method; IS-28 in Method; no A_adm note on screen',
      /<strong>Screening estimate, not a complete discharge assessment\.<\/strong>\n  <\/div>/.test(effluentHtml) &&
      /The two scenarios concern different receptors: their totals are never added together\./.test(effluentHtml) &&
      /Not a complete discharge assessment: the IS-28 Annex II II\.A\.4 sewer conditions/.test(effluentHtml) && !/A<sub>adm<\/sub> = patients/.test(effluentHtml));
    check('Caregiver: «not effective or fetal dose» moved to Method › Assumptions; «not regulatory values» kept in the criteria note and the report',
      !/fetal/.test(caregiverHtml.slice(0, caregiverHtml.indexOf('A. Case data'))) && cg.assumptions.some(a => /not automatically the individual effective dose nor the fetal dose/.test(a)) &&
      /not values fixed by regulation/.test(cg.criteria_note) && /not values fixed by regulation for this treatment/.test(caregiverHtml));
    check('Caregiver: category basis and profile distances in ⓘ (UI.setHintTip); Method link visible; table rules in an ⓘ on «During (h/d)»',
      /UI\.setHintTip\(\$\('categoryTip'\)/.test(caregiverHtml) && /UI\.setHintTip\(\$\('profileTip'\)/.test(caregiverHtml) &&
      /'See <a href="#criteriaDetails"/.test(caregiverHtml) && !/id="profileHint"/.test(caregiverHtml) &&
      /<th>During \(h\/d\) <span class="hint-tip in-cell"/.test(caregiverHtml) && /function setHintTip\(el, text\)/.test(read('js/ui.js')));
  }

  console.log('Test 32: full audit 2026-10-30, O-1…O-3 (v1.20.2)');
  {
    const ctx = vm.createContext({});
    vm.runInContext(read('data/regulatory-data.js') + ';' + read('js/regulatory.js') + ';this.R = REGULATORY;', ctx);
    const R = ctx.R, reg = JSON.parse(read('data/regulatory.json'));
    const y = R.exemptionB('Y-88'), ba = R.exemptionB('Ba-133');
    check('O-1: CSN Resolution of 16 June 2025 — Y-88 10 kBq/kg · 1E6 Bq, Ba-133 100 kBq/kg · 1E6 Bq, status «csn», never in Table B, no A1 value',
      y.status === 'csn' && y.rows[0].conc_kBq_kg === 10 && y.rows[0].activity_Bq === 1e6 &&
      ba.status === 'csn' && ba.rows[0].conc_kBq_kg === 100 && ba.rows[0].activity_Bq === 1e6 &&
      reg.csn_exemption.rows.length === 2 && reg.csn_exemption.rows.every(r => !reg.rd1217_annex4.b.some(x => x.id === r.id)) &&
      /16 June 2025/.test(y.text) && /not in the BOE/.test(y.text) && R.clearanceA1('Ba-133').status === 'not_tabulated' &&
      R.exemptionB('Tc-99m').status === 'listed' && R.exemptionB('Lu-177m').status === 'not_tabulated' &&
      /CSN Resolution of 16 June 2025 \(Y-88, Ba-133\)/.test(reg.rd1217_annex4.not_tabulated_b));
    check('O-1: Properties and Decay label the CSN values «CSN value» (screen, report, CSV), never «Table B» or «column 2/3»',
      /Exemption ≤ 1000 kg, CSN value/.test(indexHtml) && /b\.status === 'csn'/.test(indexHtml) &&
      /const col = k => \(ex\.status === 'csn' \? 'CSN value' : `column \$\{k\}`\);/.test(decayHtml) &&
      // 5 since v1.24.0: the screen builds the a) and b) labels once (keyA, keyB), the report three times
      (decayHtml.match(/\$\{col\([23]\)\}/g) || []).length === 5 && !/column [23]\$\{tag\}/.test(decayHtml) && /CSN Resolution 2025-06-16, not Table B/.test(decayHtml));
    check('O-2 / O-3: e(g) note «kept in force»; f1 is the «> 1 y» column; I-131 ⓘ asks for the administered activity (v1.22.0: no default)',
      /Annex III table a\), kept in force/.test(indexHtml) && reg.ingestion_public_adult.rows.every(r => 'f1_over_1y' in r && !('f1' in r)) &&
      /f1 \(> 1 y\)/.test(indexHtml) && /Administered activity per treatment: enter the facility's value\. For reference, patients usually leave hospital with less than 0\.8 GBq/.test(read('data/effluent-scenarios.json')));
  }

  console.log('Test 33: audit 2026-10-30 (second), A-1…A-8 (v1.20.3)');
  {
    const ctx = vm.createContext({});
    vm.runInContext(read('js/i18n-es.js') + ';this.__ES = I18N_ES;', ctx);
    const ES = ctx.__ES;
    const es = s => { if (ES.exact[s] !== undefined) return ES.exact[s]; for (const [re, rep] of ES.patterns) if (re.test(s)) { const r = s.replace(re, rep); if (r !== s) return r; } return null; };
    const nucs = JSON.parse(read('data/nuclides.json')).nuclides;
    const h007 = nucs.find(n => n.id === 'Cs-137').gamma_H007_source;
    check('A-1: Spanish for the Table B note pieces, the Cornejo deviation, the composite Mo-99 notes, the H\'(0.07) and Cs-137 Γ sources',
      /\.map\(t => `<span>\$\{UTILS\.escapeHtml\(t\)\}<\/span>`\)/.test(decayHtml) &&
      es('Progeny: Ba-137m') === 'Progenie: Ba-137m' &&
      /tabla B no lleva la nota \(b\)/.test(es('⚠ As printed in the BOE: the progeny list includes Ag-108m but its Table B row carries no note (b).')) &&
      /^recalculada .* difiere un -6,2 % del valor publicado por Cornejo et al\. \(2015\) \(45 μSv/.test(es('recalculated (ICRP 107 (2008) photon data, ICRP 74 (1996) Table A.21) differs -6,2% from the published Cornejo et al. (2015) value (45 μSv·h⁻¹·GBq⁻¹·m²).') || '') &&
      /^No se muestra un espectro/.test(es('No combined photon spectrum is shown for this composite entry; see its components (Mo-99, Tc-99m).') || '') &&
      /^Evalúe los efluentes/.test(es(nucs.find(n => n.id === 'Mo-99+Tc-99m').effluent_liquid_note) || '') &&
      /^Γ H'\(0,07\): Calculada en este proyecto/.test(es("Γ H'(0.07): " + h007) || '') &&
      /los valores incluyen el gamma de 661,7 keV/.test(es('Γ source — K-air, H*: Cornejo (2015); H′: x. Cornejo et al. — Values include ¹³⁷ᵐBa 661.7 keV gamma in secular equilibrium') || ''));
    check('A-2: no source text of the database cites an internal audit; nuclides.json v1.5 (values unchanged)',
      nucs.every(n => !/\baudit\b|R-0\d/.test([n.gamma_H007_source, n.gamma_Kair_source, n.source, n.half_life_source].filter(Boolean).join(' '))) &&
      parseFloat(JSON.parse(read('data/nuclides.json')).version) >= 1.5 && nucs.find(n => n.id === 'Cs-137').gamma_H007 === 92.27);
    check('A-3: the notices and their About copy cite the CSN Resolution of 16 June 2025 (art. 13 LPI)',
      [read('THIRD_PARTY_NOTICES.md'), aboutHtml].every(t => /Resolution of the\s+Consejo de Seguridad Nuclear of 16 June 2025/.test(t) && /csn_exemption/.test(t)));
    check('A-4: the Decay report writes regulatory values with fmtSig, the «at t» parts only for t > 0, and a CSN wording of the exemption note',
      /\$\{UTILS\.fmtSig\(row\.activity_Bq, 1\)\} Bq/.test(decayHtml) && /\$\{UTILS\.fmtSig\(row\.conc_kBq_kg, 1\)\} kBq\/kg; t = 0/.test(decayHtml) &&
      /\$\{UTILS\.fmtSig\(clearLevel, 1\)\} kBq\/kg \(/.test(decayHtml) && /const atT = ratio => \(r\.t_h > 0/.test(decayHtml) &&
      /if \(r\.t_h > 0\) rows\.push\(\[`Status at t = /.test(decayHtml) && /Exemption: the CSN values \(Annex II A\.3\.a\)/.test(decayHtml));
    const inv = mod => { const x = wbInput(); mod(x); return CG.invalidFields(x).join(); };
    check('A-5: CAREGIVER.invalidFields marks out-of-range values (none for the workbook case); the summary does not echo an invalid criterion or cycle count',
      inv(() => {}) === '' && inv(x => { x.rate_1m_uSv_h = -1; }) === 'rate_1m_uSv_h' && inv(x => { x.cycles = 1.5; }) === 'cycles' &&
      inv(x => { x.T_slow_h = 0; }) === 'T_slow_h' && inv(x => { x.rows.day.h_during = 30; }) === 'day_h_during' &&
      inv(x => { x.category = 'other'; x.manual_criterion_mSv = -1; }) === 'manual_criterion_mSv' && inv(x => { x.manual_criterion_mSv = -1; }) === '' &&
      /markRange\(CAREGIVER\.invalidFields\(input\)\)/.test(caregiverHtml) && /out\.criterion\.value > 0 \? UTILS\.num/.test(caregiverHtml) &&
      /Number\.isInteger\(input\.cycles\) && input\.cycles >= 1/.test(caregiverHtml));
    check('A-6: every chart canvas has role="img" and an aria-label',
      [decayHtml, doseHtml, caregiverHtml, indexHtml].every(h => (h.match(/<canvas [^>]*>/g) || []).every(c => /role="img"/.test(c) && /aria-label="[^"]{10,}"/.test(c))));
    check('A-7: Dose compares the public lens (15 mSv/y) and skin (50 mSv/y) limits of RD 1029/2022 art. 15.2, on screen and in the report',
      /of 15 mSv\/y public limit/.test(doseHtml) && /of 50 mSv\/y public limit \(skin\)/.test(doseHtml) &&
      /of 15 mSv\/y \(public\)/.test(doseHtml) && /of 50 mSv\/y \(public, skin\)/.test(doseHtml));
  }

  console.log('Test 34: version in the footer (v1.21.0)');
  {
    const pagesV = { index: indexHtml, decay: decayHtml, dose: doseHtml, effluent: effluentHtml, caregiver: caregiverHtml, about: aboutHtml };
    const uiJs = read('js/ui.js');
    check('every page footer ends with an empty .app-version span (translate="no") filled by UI.initVersion() from UTILS.APP_VERSION; no version number written in the HTML',
      Object.values(pagesV).every(h => {
        const foot = h.slice(h.indexOf('<footer class="site-footer">'), h.indexOf('</footer>'));
        return /<span class="app-version" translate="no"><\/span>\n$/.test(foot) && /UI\.initVersion\(\);/.test(h) && !/\bv?1\.\d+\.\d+\b/.test(foot);
      }) &&
      /function initVersion\(\) \{[\s\S]{0,200}'· v' \+ UTILS\.APP_VERSION/.test(uiJs) && /\n    initVersion,\n/.test(uiJs));
    check('the version policy is recorded: 1.x until the first release distributable to third parties, then 2.0',
      /until the first release that may be distributed to third\s+parties/.test(read('docs/DEVELOPMENT.md')) && /Which version am I using\?/.test(read('docs/USER_GUIDE.md')));
  }

  console.log('Test 35: review of another AI\'s analysis, points 1–16 (v1.22.0)');
  {
    const eff = JSON.parse(read('data/effluent-scenarios.json'));
    const i131 = eff.nuclides.find(n => n.id === 'I-131');
    const nucs = JSON.parse(read('data/nuclides.json'));
    const g = read('docs/USER_GUIDE.md'), ge = read('docs/USER_GUIDE.es.md');
    check('1/2: worker and public limits named apart (art. 11 / art. 15); Γ aria-labels read «square metre per hour per GBq»',
      /Exposed workers \(art\. 11\.2\.a\) — both conditions must be satisfied/.test(doseHtml) && /of 50 mSv in one year \(exposed workers\)/.test(doseHtml) &&
      /of 100 mSv in 5 consecutive years \(exposed workers\)/.test(doseHtml) && /\*\*members of the public\*\* \(art\. 15\): 1 mSv\/y effective, lens of the eye 15 mSv\/y, skin 50 mSv\/y/.test(g) &&
      /\*\*miembros del público\*\* \(art\. 15\)/.test(ge) && !/per GBq per square metre/.test(indexHtml) && (indexHtml.match(/square metre per hour per GBq/g) || []).length === 3);
    check('3/4: inhalation coefficients declare AMAD 1 µm; I-131 has no default activity, is not included, and an empty field is an error only when included',
      eff.nuclides.every(n => /AMAD 1 µm \(ICRP 119\); not applicable to gases or vapours/.test(n.e_inh.source)) && /AMAD 1 µm \(ICRP 119\), not to gases or vapours/.test(effluentHtml) &&
      i131.source_term.activity_per_cycle_GBq === null && i131.include_default === false && /usually leave hospital with less than 0\.8 GBq/.test(i131.source_term.activity_label) &&
      /function readActivity\(el, included, id\)/.test(effluentHtml) && /if \(!included\) return null;/.test(effluentHtml) &&
      eff.meta.version.localeCompare('2.6.0', undefined, { numeric: true }) >= 0);   // 2.6.0 or later (2.7.0: v1.23.0)
    check('5/10: the Y-90 container values are «hypothetical» on screen, report, CSV and docs; «no photon line passes the filter»',
      /hypothetical container values/.test(doseHtml) && /HYPOTHETICAL VALUES, no primary source or documented derivation/.test(read('js/report.js')) &&
      /'Y-90 hypothetical container values'/.test(doseHtml) && /HYPOTHETICAL, NOT TRACEABLE/.test(read('js/data.js')) && /hypothetical container values/.test(read('README.md')) &&
      !/Experimental container estimates|container values are estimates|ESTIMATE, no primary source/.test(doseHtml + read('js/report.js')) &&
      /no photon line passes the app's filter/.test(g) && /ninguna línea fotónica supera el filtro de la aplicación/.test(ge) && !/El Y-90 no tiene constantes fotónicas\./.test(ge));
    check('6/7: Γ provenance — Cs-137 and Mo-99+Tc-99m keep the published H*(10), 24 of 32 within ±2 %; no «due to updated nuclear data»; constants test declared a regression check',
      /except the H\*\(10\) of Cs-137 and Mo-99\+Tc-99m, which keep the published value; 24 of the 32/.test(indexHtml) && /24 of the 32 Γ\^H\\\*\(10\) lie within ±2 %/.test(g) &&
      /24 de las 32 Γ\^H\\\*\(10\)/.test(ge) && !/23 of the 32|23 de los 32/.test(g + ge) && !/due to updated nuclear data/.test(read('README.md')) &&
      /Regression checks of the nuclide constants/.test(read('test/validate-constants.js')) &&
      (() => { const c = nucs.nuclides.filter(n => n.cornejo_validation && n.cornejo_validation.gamma_H10_Cornejo != null);
        return c.length === 32 && c.filter(n => Math.abs(n.gamma_H10 / n.cornejo_validation.gamma_H10_Cornejo - 1) <= 0.02).length === 24; })());
    check('8/9/15/16: «adopted in this application» (not «the Forum does not assign»); Demir ± presumed; Spanish button label; RD 601/2019 and the full Gayol Vilorio title; conditional update note',
      !/the Forum does not assign|que el Foro no asigna/.test(g + ge) && /other than the one adopted in this application for that scenario/.test(g) &&
      /presumed for Demir 2016/.test(g) && /presunta en Demir 2016/.test(ge) && !/Use the adopted restriction in the table/.test(ge) && /Usar la restricción adoptada en la tabla/.test(ge) &&
      [g, ge].every(t => /Real Decreto 601\/2019/.test(t) && /Cálculo del periodo de restricciones tras el alta radiológica de pacientes sometidos a terapia metabólica/.test(t)) &&
      /until the update has been downloaded and installed/.test(g) && /hasta que la actualización se haya descargado e instalado/.test(ge));
    check('11/12/13/14: distribution waits for the ICRP permission; LICENSE.TXT may live outside the root (packaging choice); package smoke run from the repository with --base; Cr-51 «other»',
      /distribution to third\s+parties also waits for the ICRP reuse permission/.test(read('docs/DEVELOPMENT.md')) &&
      [read('THIRD_PARTY_NOTICES.md'), aboutHtml].every(t => /is a\s+packaging choice of this project/.test(t) && !/moved into a/.test(t) && !/case-insensitive/.test(t)) &&
      /From the source repository \(the package does not contain `tools\/`\)/.test(read('docs/DEVELOPMENT.md')) &&
      nucs.nuclides.find(n => n.id === 'Cr-51').modality === 'other' && nucs.version === '1.6');
  }

  console.log('Test 36: indented lists, Spanish coefficient notes, no workbook references in Effluent, catchment 100 % (v1.23.0)');
  {
    const eff = JSON.parse(read('data/effluent-scenarios.json'));
    const cg = JSON.parse(read('data/caregiver.json'));
    const css = read('css/style.css');
    const g = read('docs/USER_GUIDE.md'), ge = read('docs/USER_GUIDE.es.md');
    const esCtx = vm.createContext({});
    vm.runInContext(read('js/i18n-es.js') + ';this.__ES = I18N_ES;', esCtx);
    const I18N_ES = esCtx.__ES;
    check('lists: one zero-specificity rule after the reset restores the indentation (class rules still win)',
      /:where\(ul, ol\) \{ padding-left: 1\.2rem; \}/.test(css) &&
      css.indexOf(':where(ul, ol)') > css.indexOf('box-sizing: border-box; margin: 0; padding: 0;'));
    const i18nSrc = read('js/i18n.js');
    check('collapsibles: paragraphs and lists separated (zero specificity); Spanish catalog decimals follow the header separator, quotations «…» kept, re-applied on nm-decimal-change',
      /:where\(details\) :where\(p, ul, ol\) \+ :where\(p, ul, ol\),/.test(css) &&
      /s\.replace\(\/«\[\^»\]\*»\|\(\\d\),\(\?=\\d\)\/g/.test(i18nSrc) && /return r === null \? s : withSeparator\(r\);/.test(i18nSrc) &&
      /addEventListener\('nm-decimal-change', \(\) => \{ if \(lang === 'es'\) translateAll\(\); \}\)/.test(i18nSrc) &&
      /«1\.5» o «1,5»/.test(read('js/i18n-es.js')));
    check('Effluent: «Coefficients used» notes translatable — no translate="no" on #coeffSources, each label and text in its own element, catalog entries present',
      /<ul class="ref-list text-sm mt-1" id="coeffSources"><\/ul>/.test(effluentHtml) && /const part = s => `<span>\$\{esc\(s\)\}<\/span>`;/.test(effluentHtml) &&
      ['All nuclides', 'k Sc. 2: not calculated.', 'Half-life:', eff.coefficient_notes.k_s1, eff.coefficient_notes.k_s2_quantity, eff.coefficient_notes.e_inh_basis]
        .concat(eff.nuclides.map(n => n.e_inh.type_note), eff.nuclides.filter(n => n.k_ext.s2).map(n => n.k_ext.s2.source))
        .every(s => I18N_ES.exact[s] !== undefined));
    // Distributed Effluent texts (data, page, guides) name no workbook, sheet, cell or plant code
    const effTexts = JSON.stringify(eff) + effluentHtml.replace(/\/\/[^\n]*/g, '') + g.split('### 4.')[1].split('### 5.')[0] + ge.split('### 4.')[1].split('### 5.')[0];
    check('Effluent: no workbook, sheet, cell, xlsx or PRTR plant code in the data, the page or the guide section',
      !/workbook|[Ll]ibro|xlsx|\bcells? [A-Z]\d|sheet Escenario|f_san|7504|PEMAR/.test(effTexts));
    check('Effluent: catchment default 100 % (conservative), stated in its source; guide example 3330 GBq/y → 3.55 mSv/y',
      eff.parameters.s2.catchment_pct.value === 100 && /Default 100 %: all patients assumed to live in the catchment \(conservative\)/.test(eff.parameters.s2.catchment_pct.source) &&
      /100 % catchment, the default\): Lu-177 3330 GBq\/y → 3\.55 mSv\/y/.test(g) && /100 % de zona servida, el valor por defecto\): Lu-177 3330 GBq\/a → 3,55 mSv\/a/.test(ge) &&
      eff.meta.version.localeCompare('2.7.0', undefined, { numeric: true }) >= 0);
    check('Caregiver: presets and self-check without «source workbook v6», «workbook preset» or sheet names; the port statement stays',
      !/workbook v6|source workbook|Source-workbook|workbook preset|Comprobación sheet/.test(JSON.stringify(cg.kinetic_presets) + cg.reference_cases.note + caregiverHtml) &&
      /^Port of the workbook Dosis_acompanantes_simple_v2\.1\.xlsx/.test(cg.meta.origin) &&
      /reference cases computed with the author's original spreadsheet/.test(caregiverHtml));
  }

  console.log('Test 37: review of another AI\'s text audit (v1.23.0)');
  {
    const eff = JSON.parse(read('data/effluent-scenarios.json'));
    const cg = JSON.parse(read('data/caregiver.json'));
    check('Effluent: every parameter checked against its data-file range with the visible name and unit before the physics; source-term fields named',
      /const outOfRange = \(p, v\) => v < \(p\.min \?\? 0\) \|\| \(p\.max !== undefined && v > p\.max\) \|\| \(p\.positive && !\(v > 0\)\);/.test(effluentHtml) &&
      /\$\{SCEN_NAME\[s\]\} — \$\{p\.label\}: enter a value \$\{rangeText\(p\)\}\./.test(effluentHtml) &&
      /'patients per year cannot be negative'/.test(effluentHtml) && /'the fraction excreted in hospital must be between 0 and 1'/.test(effluentHtml) &&
      Object.values(eff.parameters).flatMap(g => Object.values(g)).every(p => typeof p.min === 'number') &&
      /no decay credit\)\.$/.test(eff.parameters.common.tank_limit_GBq_y.hint) && /if less activity enters the tanks, all of it is discharged/.test(eff.parameters.common.tank_limit_GBq_y.hint));
    check('Dose: Y-90 note says hypothetical container values (never «estimate»); «tabulated range» with table-edge values; «Dose limit comparison»; «Transmission through the patient»',
      /illustrative bremsstrahlung calculation with\s*<strong>hypothetical<\/strong> container values/.test(doseHtml) && !/bremsstrahlung estimate/.test(doseHtml) &&
      !/VALIDATED RANGE|validated range:/i.test(doseHtml.replace(/\/\/[^\n]*/g, '')) && /OUT OF TABULATED RANGE — /.test(doseHtml) &&
      /Values at the table edge are used; accuracy outside the tables is not established/.test(doseHtml) &&
      /<h3 class="card-title">Dose limit comparison<\/h3>/.test(doseHtml) && !/Annual dose limit comparison/.test(doseHtml) &&
      /for="patientTx">Transmission through the patient/.test(doseHtml));
    check('Decay: exemption heading without «Table B», the values named per case (Table B or CSN values); mass hint names the per-mass criteria; target date «must not be before»',
      /Exemption assessment &mdash; RD 1217\/2024<\/h3>/.test(decayHtml) && /Values of Annex IV Table B \(Annex II A\.1 a and b\)\./.test(decayHtml) &&
      /'Exemption assessment — RD 1217\/2024, CSN values \(Annex II A\.3\.a\)'/.test(decayHtml) && /\['CSN values', /.test(decayHtml) &&
      /the total-activity criterion needs no mass/.test(decayHtml) && /Target date must not be before the reference date\./.test(decayHtml));
    check('Caregiver: inverse heading without «same restriction in both rows»; self-check «REVIEW» names a disagreement, not its cause; inverse note allows 0 d and the rate at discharge; «Own criterion»',
      /<h3 class="card-title mt-2">Inverse calculations<\/h3>/.test(caregiverHtml) && /The maximum rate uses the restriction days entered/.test(caregiverHtml) &&
      !/formula has been altered/.test(caregiverHtml) && /does not replace an independent validation/.test(caregiverHtml) &&
      /it may be 0 d/.test(cg.inverse_note) && /or the rate at discharge/.test(cg.inverse_note) && !/exhaust/.test(cg.inverse_note) &&
      /Own criterion \(mSv per treatment\)/.test(caregiverHtml) && !/Manual criterion/.test(caregiverHtml) && cg.meta.version === '1.15');
    check('Properties: «no Cornejo et al. (2015) comparison value» instead of «no published comparison»',
      /no Cornejo et al\. \(2015\) comparison value; calculated in the same way/.test(indexHtml) && !/no published comparison;/.test(indexHtml));
  }

  console.log('Test 38: acceptance sheet reduced to the independent checks (v1.23.1)');
  {
    const acc = read('docs/ACCEPTANCE_TEST.md');
    const rowsA = acc.match(/^\| A\d+ \|[^\n]*/gm) || [];
    check('9 calculation cases, each with an independent check (published table or hand calculation); 5 checks; automated evidence names the suites and browser-smoke',
      rowsA.length === 9 && (acc.match(/^\| B\d+ \|/gm) || []).length === 5 &&
      rowsA.every(r => /Cornejo|Oumano|NCRP 155|RD 1217\/2024|RD 783\/2001|Foro CSN-SEPR-SEFM|A mano/.test(r)) &&
      /node tools\/browser-smoke\.js/.test(acc) && /validate-constants\.js/.test(acc) &&
      /Desviación \+8 %: revisar y justificar/.test(acc) && !/(?:del|el) servicio\b|criterios del área/.test(acc));
  }

  console.log('Test 39: review of another AI\'s audit of v1.23.1 (v1.24.0)');
  {
    // Finding 4: decay modes by the change of Z and A, products without an ICRP 107 record kept
    const dm = id => I.get(id).decay_modes.map(d => `${d.mode}>${d.daughter}:${d.branching}${d.end_of_chain ? '!' : ''}`).join(' ');
    check('ICRP 107 index: Kr-85m IT → Kr-85 21.4 % and β⁻ → Rb-85 78.6 % (was «B- → Kr-85 21.4 %»); K-40 both stable branches',
      dm('Kr-85m') === 'IT>Kr-85:0.214 B->Rb-85:0.786!' && dm('K-40') === 'B->Ca-40:0.8914! EC/B+>Ar-40:0.1086!' &&
      dm('Lu-177m') === 'IT>Lu-177:0.217 B->Hf-177:0.783!' && dm('Eu-152').includes('B->Gd-152'), `${dm('Kr-85m')} | ${dm('K-40')}`);
    const allModes = require(path.join(ROOT, 'data/icrp107-index.json')).nuclides;
    const ends = allModes.flatMap(n => n.decay_modes.filter(d => d.end_of_chain));
    console.log(`  (index: ${ends.length} end-of-chain branches of ${new Set(allModes.filter(n => n.decay_modes.some(d => d.end_of_chain)).map(n => n.id)).size} parents)`);
    check('ICRP 107 index: 578 end-of-chain branches, none of them in the index (progeny and Γ unchanged); Mo-99 progeny Tc-99m 0.965',
      ends.length === 578 && ends.every(d => !I.get(d.daughter)) &&
      Math.abs(I.progeny('Mo-99').find(m => m.id === 'Tc-99m').fraction - 0.9654) < 5e-4);
    check('ICRP 107 index: no atomic_mass_u (the original NDX masses are ~1 u high); photon energies at source precision',
      allModes.every(n => !('atomic_mass_u' in n)) && I.get('Cd-109').photons.some(p => p.energy_keV === 88.0336));
    check('Dose: representative energy shown to 0.1 keV with the user\'s separator',
      /const repE = UTILS\.num\(Number\(n\.representative_energy_keV\.toFixed\(1\)\)\)/.test(doseHtml));
    // Finding 2: exemption notes shared by screen and report; above 1000 kg neither a) nor b)
    check('Decay: screen and report use the same applicability notes (K-40 note (1) reaches the report)',
      /const exemptionRowNotes = row =>/.test(decayHtml) && /exemptionRowNotes\(row\)\.map\(t => `<span>/.test(decayHtml) &&
      /for \(const t of exemptionRowNotes\(row\)\) rows\.push\(\['Note', t\]\)/.test(decayHtml) &&
      !/if \(row\.progeny\.length \|\| row\.source_inconsistency\) rows\.push/.test(decayHtml));
    check('Decay: above 1000 kg a) and b) are «not applicable» (Table B and CSN values are for moderate quantities), screen and report',
      /weight_kg !== null && weight_kg > 1000 \? notApplicable/.test(decayHtml) && /massAbove\s*\n?\s*\? 'not applicable: mass above 1000 kg — Table B and the CSN values/.test(decayHtml) &&
      /Annex IV B: not more than 1000 kg\); Annex II A\.1\.c applies/.test(decayHtml));
    // Finding 3: whole-day root of the minimum restriction
    const x = CG.defaultInput(); x.rate_1m_uSv_h = 5; x.cycles = 1; x.rows.day.days = 1; x.rows.sleep.days = 1;
    x.category = 'other'; x.manual_criterion_mSv = 1;
    x.manual_criterion_mSv = CG.evaluate(x).treatment_mSv;    // criterion = dose with exactly 1 d
    const r1 = CG.evaluate(x);
    check('Caregiver: a whole-day solution (1 d, root 1.0000000000000018) is adopted as 1 d, not 2',
      r1.inverse.adopted_d === 1 && Math.abs(r1.inverse.minRestriction_d - 1) < 1e-9, `${r1.inverse.minRestriction_d} → ${r1.inverse.adopted_d}`);
    x.manual_criterion_mSv *= 0.999;
    check('Caregiver: a root just above a whole day still rounds up (criterion −0.1 % → 2 d)', CG.evaluate(x).inverse.adopted_d === 2);
    check('Caregiver: the product-information hint says its periods may count from each administration and differ by contact and person',
      /may count its periods from each administration/.test(caregiverHtml) && /This app counts from discharge/.test(caregiverHtml));
    // Finding 5: Effluent Scenario 1 report version and bremsstrahlung bias; sludge density and 5090 t/y
    const eff39 = JSON.parse(read('data/effluent-scenarios.json'));
    const s1 = eff39.nuclides.map(n => n.k_ext.s1.report_file);
    check('Effluent: Scenario 1 coefficients cite the current PHITS report (md ddb2be74…, pdf cdbe22f5…); values unchanged',
      s1.every(f => f.sha256.startsWith('ddb2be747246') && f.pdf_sha256.startsWith('cdbe22f5386d')) &&
      eff39.nuclides.find(n => n.id === 'Lu-177').k_ext.s1.value === 2.295e-6 && eff39.meta.version === '2.8.0');
    check('Effluent: bremsstrahlung stated as a bounded one-sided bias (+0.55 % Lu-177), not «not bounded»',
      /one-sided bias bounded at \+0\.55 % for Lu-177/.test(effluentHtml) && /\+0 to \+0\.55 % \(Lu-177\)/.test(eff39.scenario1_geometry.note) &&
      !/not included nor bounded|has not been bounded/.test(effluentHtml + JSON.stringify(eff39)));
    check('Effluent: density hint says k is for 1200 kg/m³; 5090 t/y is a PRTR transfer of the order of a real declaration, no plant named',
      /calculated for sludge of 1200 kg\/m³/.test(eff39.parameters.s2.wet_density_kg_m3.hint) &&
      /waste TRANSFER, not necessarily the plant's total annual production/.test(eff39.parameters.s2.wet_sludge_t_per_y.source) &&
      !/Buenos Aires|Tenerife|7504/.test(JSON.stringify(eff39)));
  }

  console.log();
  console.log('Test 40: review of another AI\'s audit of v1.24.0 (v1.25.0)');
  {
    // Finding 1: isomer letter after the mass, one ordered suggestion list
    const N = ctx.NUCLIDE_ID;
    const norm = { '86mY': 'Y-86m', '90mY': 'Y-90m', '177mLu': 'Lu-177m', '99mTc': 'Tc-99m', '99mtc': 'Tc-99m',
      '177Lu': 'Lu-177', Lu177: 'Lu-177', '90Y': 'Y-90', '18F': 'F-18', '131I': 'I-131', 'Lu-177m': 'Lu-177m' };
    const badNorm = Object.entries(norm).filter(([q, id]) => N.normalize(q) !== id).map(([q]) => `${q}→${N.normalize(q)}`);
    check('NUCLIDE_ID: 86mY → Y-86m and 90mY → Y-90m (were «My-86», «My-90»); 99mTc, 177Lu, Lu177, 18F unchanged',
      badNorm.length === 0, badNorm.join(', '));

    pctx.NUCLIDE_DATA = jsonData;
    vm.runInContext(read('js/db.js').replace(/^const DB =/m, 'var DB ='), pctx);
    const D = vm.runInContext('DB', pctx);
    await D.load();
    const simple = D.getAll().filter(n => !n.id.includes('+'));
    const variants = simple.flatMap(n => { const [el, mass] = n.id.split('-'); return [[`${mass}${el}`, n.id], [`${el}${mass}`, n.id]]; });
    const wrong = variants.filter(([q, id]) => { const s = D.suggest(q); return !s.length || s[0].id !== id || s[0]._icrp107; });
    console.log(`  (${variants.length} dashless queries over ${simple.length} curated ids)`);
    check('DB.suggest: every dashless query (177Lu, Lu177, 90Y, 99mTc…) lists the curated nuclide FIRST (78 of 78 failed in v1.24.0)',
      variants.length === 78 && wrong.length === 0, wrong.slice(0, 8).map(([q]) => `${q}→${(D.suggest(q)[0] || {}).id}`).join(', '));
    const ids = q => D.suggest(q).map(n => n.id);
    check('DB.suggest: Lu-177 before Lu-177m (marked as ICRP 107); 18F lists no hafnium; 86mY → Y-86m; the Mo-99+Tc-99m entry is found',
      ids('177Lu')[0] === 'Lu-177' && ids('177Lu').includes('Lu-177m') && !ids('18F').some(id => id.startsWith('Hf-')) &&
      ids('86mY')[0] === 'Y-86m' && ids('99Mo').includes('Mo-99+Tc-99m') && ids('Lu-177')[0] === 'Lu-177',
      `${ids('177Lu').join(' ')} | ${ids('18F').join(' ')}`);
    const dup = q => D.suggest(q).filter(n => n._icrp107 && D.getById(n.id)).length;
    check('DB.suggest: no ICRP 107 copy of a curated id in any list (Lu, Y, Tc, F-18)',
      ['Lu', 'Y', '177', 'Tc', '18F', 'F-18', 'I-13'].every(q => dup(q) === 0));
    for (const [html, name] of [[doseHtml, 'Dose'], [decayHtml, 'Decay']]) {
      check(`${name}: the picker uses DB.suggest (the curated-id filter that hid Lu-177 is gone)`,
        /showDropdown\(DB\.suggest\(q\)\)/.test(html) && !/filter\(n => !DB\.getById\(n\.id\)\)/.test(html) &&
        /\$\{UI\.metastableTag\(n\.id\)\}/.test(html));
      // Finding 2: editing the box invalidates the result; Escape restores the previous nuclide
      check(`${name}: editing the nuclide box recalculates (→ «Select a nuclide from the list», results, report and CSV hidden); Escape restores`,
        /selectedNuclide = null;\s*if \(liveReady\) calculate\(\);/.test(html) &&
        /if \(!hiddenSelect\.value && lastSelectedId\) selectNuclide\(lastSelectedId\);/.test(html) &&
        /lastSelectedId = id;/.test(html));
    }
    check('UI.metastableTag marks -NNNm/n ids in its own element, translated («metaestable»)',
      /function metastableTag\(id\)[\s\S]{0,200}\/-\\d\+\[mn\]\\d\?\$\//.test(read('js/ui.js')) &&
      /'metastable': 'metaestable'/.test(read('js/i18n-es.js')));

    // Finding 3: Properties keeps one record per id; the CSV reads regulatory values by row
    const indexHtml40 = read('index.html');
    // (v1.25.1: the same rule, written as a loop that also keeps the modality filter — Test 41)
    check('Properties: an ICRP 107 fallback hit with a curated record shows the curated record',
      /const rec = DB\.getById\(n\.id\);\s*if \(rec\) \{ if \(byModality\(rec\)\) add\(rec\); \}\s*else add\(enrichIcrpNuclide\(n\)\);/.test(indexHtml40));
    check('Properties CSV: A1, discharge level and e(g) of non-curated rows from REGULATORY, decided by the row (no «!DB.getById» guard)',
      /const curatedRow = n => !n\._icrp107 && !n\._regOnly;/.test(indexHtml40) && /const ingestionOf = n =>/.test(indexHtml40) &&
      !/c\.status === 'listed' && !DB\.getById\(n\.id\)/.test(indexHtml40) && !/if \(DB\.getById\(n\.id\)\) return '';/.test(indexHtml40));

    // Finding 4: BET read by fixed width
    const n16 = I.get('N-16');
    check('ICRP 107 index: N-16 beta endpoint 10.4207 MeV (was 9: the rows above 10 MeV have touching fields)',
      n16.e_max_beta_MeV === 10.4207 && n16.beta_yield_per_decay === 1.003, `${n16.e_max_beta_MeV}`);
    if (fs.existsSync(path.join(ROOT, 'tools/parse-icrp107.js'))) {
      const parser = read('tools/parse-icrp107.js');
      check('parse-icrp107: BET rows by fixed width (columns 1–8), point count checked per block, unreadable rows throw',
        /const eField = line\.slice\(0, 8\)\.trim\(\);/.test(parser) && /readPoints !== expectedPoints/.test(parser) &&
        /throw new Error\(`BET file not read completely/.test(parser) && !/const parts = trimmed\.split\(\/\\s\+\/\);\s*if \(parts\.length < 2\) continue;/.test(parser));
    }

    // Finding 5: values that restate an input are not rounded away
    const U = utilsCtx.__UTILS;
    check('UTILS.fmtTrace: 1.04 → «1.04» (fmt gave «1.0»), 4.5639e-8 → «4.5639×10⁻⁸», 2 → «2», 1/3 → «0.333333»',
      U.fmtTrace(1.04) === '1.04' && U.fmtTrace(4.5639e-8) === '4.5639×10⁻⁸' && U.fmtTrace(2) === '2' && U.fmtTrace(1 / 3) === '0.333333',
      `${U.fmtTrace(1.04)} ${U.fmtTrace(4.5639e-8)} ${U.fmtTrace(1 / 3)}`);
    check('Dose: exposure time in the report as entered, CSV with Exposure_input/Exposure_unit; no fmt(t_h) left',
      /\['Exposure time per administration', r\.expUnit === 'h' \? `\$\{UTILS\.num\(r\.expRaw\)\} h`/.test(doseHtml) &&
      /'Exposure_input', 'Exposure_unit', 'Exposure_per_administration_h'/.test(doseHtml) && !/UTILS\.fmt\((r\.)?t_h\)/.test(doseHtml));
    check('Decay: Time_h to 10 significant figures with the requested row flagged; elapsed input and unit exported; exact highlight',
      /const timeCells = s => \[Number\(s\.toPrecision\(10\)\), s === t_h \? 'yes' : ''\];/.test(decayHtml) &&
      !/s\.toFixed\(4\)/.test(decayHtml) && /'Elapsed_time_input', 'Elapsed_time_unit',/.test(decayHtml) &&
      /'Time_h', 'Requested_time', 'Concentration_kBqPerKg'/.test(decayHtml) && /const highlight = s === t_h \?/.test(decayHtml) &&
      !/Math\.abs\(s - t_h\) < 0\.001/.test(decayHtml));

    // Finding 6: Effluent with no nuclide included is an input state, not a 0 mSv/y result
    check('Effluent: no nuclide included → input error, results and exports hidden; source-term columns cleared',
      /if \(!input\.nuclides\.some\(n => n\.include\)\) \{\s*throw Object\.assign\(new RangeError\('No nuclide included: include at least one nuclide in the source term\.'\)/.test(effluentHtml) &&
      /textContent = '—';[\s\S]{0,200}tankStatus'\)\.textContent = '';\s*last = null;/.test(effluentHtml) &&
      /'No nuclide included: include at least one nuclide in the source term\.': 'Ningún nucleido incluido/.test(read('js/i18n-es.js')));
  }

  console.log();
  console.log('Test 41: verification of v1.25.0 (v1.25.1)');
  {
    // Isomer letter in any capitalisation when the suffix has three letters
    const N = ctx.NUCLIDE_ID;
    const norm = { '99MTC': 'Tc-99m', '99mtc': 'Tc-99m', '137MBA': 'Ba-137m', '86mY': 'Y-86m', '99Tc': 'Tc-99', '99Mo': 'Mo-99' };
    const bad = Object.entries(norm).filter(([q, id]) => N.normalize(q) !== id).map(([q]) => `${q}→${N.normalize(q)}`);
    check('NUCLIDE_ID: 99MTC → Tc-99m (no rows in v1.25.0), 137MBA → Ba-137m; 86mY, 99Tc, 99Mo unchanged', bad.length === 0, bad.join(', '));
    // Finding 3: exact identifiers found by a substring of a curated entry
    const D41 = vm.runInContext('DB', pctx);
    const exact = ['Tc-99', 'Mo-99', 'At-217', 'Bi-213', 'Fr-221', 'Pb-209', 'Po-213', 'Tl-209', 'Bi-211', 'Pb-211', 'Po-215', 'Rn-219', 'Tl-207', 'Rh-103m'];
    const firstOf = q => (D41.suggest(q)[0] || {}).id;
    const miss = [...exact.map(id => [id, id]), ['99Tc', 'Tc-99'], ['99Mo', 'Mo-99']].filter(([q, id]) => firstOf(q) !== id);
    check('DB.suggest: the 14 exact ids hidden in Properties (Tc-99, Mo-99, the Ra-223/Ac-225 progeny, Rh-103m) and 99Tc/99Mo come first',
      miss.length === 0, miss.map(([q]) => `${q}→${firstOf(q)}`).join(', '));
    const indexHtml41 = read('index.html');
    check('Properties: exact identifier first from either source; curated partial matches; ICRP 107 fallback keeps the modality filter for curated records',
      /const exactId = NUCLIDE_ID\.normalize\(activeSearch\);/.test(indexHtml41) &&
      /if \(exactCurated\) \{ if \(byModality\(exactCurated\)\) add\(exactCurated\); \}/.test(indexHtml41) &&
      /if \(rec\) \{ if \(byModality\(rec\)\) add\(rec\); \}/.test(indexHtml41) &&
      !/icrpResults\.map\(n => DB\.getById\(n\.id\) \|\| enrichIcrpNuclide\(n\)\)/.test(indexHtml41));
    // Finding 1: nothing of the previous nuclide outside the results card
    check('Dose: editing the nuclide box also refreshes the HVL box, the Y-90 note and the progeny selector',
      /if \(liveReady\) calculate\(\);[\s\S]{0,400}updateShieldingAvailability\(null\);\s*updateProgenyControl\(null\);\s*updateHvlInfo\(\);\s*showDropdown\(DB\.suggest\(q\)\)/.test(doseHtml));
    // Findings 2 and 5: no time and no patient transmission rounded by fmt()
    const fmtTime = decayHtml.match(/UTILS\.fmt\(\s*(r\.)?(t_h|t_clear_h|tTarget_h|tT|s|h)\b[^)]*\)/g) || [];
    check('Decay: no time through UTILS.fmt (the A1 status read «t = 1.0 h» for 1.04 h); computed crossing and target times to 4 significant figures',
      fmtTime.length === 0 && (decayHtml.match(/fmtTrace\(t_clear_h(\/24)?, 4\)/g) || []).length >= 2 && /const fmtT = h => [^\n]*fmtTrace\(h, 4\)/.test(decayHtml),
      fmtTime.join(' '));
    check('Decay report: specific activity read against the A1 level with fmtRatio', /UTILS\.fmtRatio\(specAt, clearLevel\)/.test(decayHtml) && /UTILS\.fmtRatio\(specA0, clearLevel\)/.test(decayHtml));
    check('Dose: patient transmission as entered (1.04 % printed «1.0%»): no UTILS.fmt(patientTx…) left',
      !/UTILS\.fmt\(\s*(r\.)?patientTx/.test(doseHtml) && (doseHtml.match(/UTILS\.fmtTrace\((r\.)?patientTx ?\* ?100\)/g) || []).length === 3);
    check('Acceptance sheet A4: the unrounded first HVL written as computed (0,24276 mm, +3,7 %)',
      read('docs/ACCEPTANCE_TEST.md').includes('0,24276 mm') && !read('docs/ACCEPTANCE_TEST.md').includes('0,2428 mm'));
  }

  console.log();
  console.log('Test 42: verification of v1.25.1 (v1.25.2)');
  {
    // Finding 1: one rule for a verdict against a limit (UTILS.exceeds)
    const uctx = vm.createContext({ document: { createElement: () => ({}) } });
    vm.runInContext(read('js/utils.js').replace('const UTILS', 'var UTILS'), uctx);
    const U = vm.runInContext('UTILS', uctx);
    const cctx = vm.createContext({ console });
    for (const f of ['js/data.js', 'js/physics.js']) vm.runInContext(read(f), cctx);
    const C = vm.runInContext('CALC', cctx);
    check('UTILS.exceeds: equality and 1 ulp are not above; 10.001 and 10·(1 + 1e-9) are; 9.999 is not; LIMIT_REL_TOL = 1e-12',
      typeof U.exceeds === 'function' && U.LIMIT_REL_TOL === 1e-12 &&
      !U.exceeds(10, 10) && !U.exceeds(10.000000000000002, 10) && U.exceeds(10.001, 10) && U.exceeds(10 * (1 + 1e-9), 10) &&
      !U.exceeds(9.999, 10) && !U.exceeds(0, 0) && U.exceeds(1e-300, 0));
    // 4000 synthetic cases exactly at 10 kBq/kg: mass i g (1..2000), A = i/100 kBq or i/100000 MBq,
    // through the app's paths (Table A1: via kBq; the old Table B: A0_MBq·1e3)
    let strictA1 = 0, strictB = 0, tolA1 = 0, tolB = 0, disagree = 0, n42 = 0;
    for (let i = 1; i <= 2000; i++) {
      const w = i / 1000;
      for (const [A, unit] of [[i / 100, 'kBq'], [i / 100000, 'MBq']]) {
        const A0_MBq = C.convertActivity(A, unit, 'MBq');
        const cA1 = C.convertActivity(A0_MBq, 'MBq', 'kBq') / w, cB = A0_MBq * 1e3 / w;
        n42++;
        if (cA1 > 10) strictA1++;
        if (cB > 10) strictB++;
        if (U.exceeds(cA1, 10)) tolA1++;
        if (U.exceeds(cB, 10)) tolB++;
        if (U.exceeds(cA1, 10) !== U.exceeds(cB, 10)) disagree++;
      }
    }
    console.log(`  (sweep: ${n42} cases at the level; strict comparison: ${strictA1} false excesses via kBq, ${strictB} via A0_MBq·1e3)`);
    check('4000 cases exactly at the A1/B level: 0 false excesses and 0 disagreements with UTILS.exceeds (the strict comparison gives some — the test bites)',
      n42 === 4000 && strictA1 + strictB > 0 && tolA1 === 0 && tolB === 0 && disagree === 0,
      `strict ${strictA1}/${strictB}, tolerant ${tolA1}/${tolB}, disagree ${disagree}`);
    check('fmtRatio: a value within the tolerance of the threshold shows as the threshold (10.000000000000002 vs 10 → «10.0», not 12 decimals); 10.04 → «10.04»',
      U.fmtRatio(10.000000000000002, 10) === '10.0' && U.fmtRatio(10.04, 10) === '10.04' && U.fmtRatio(1.04) === '1.04',
      `${U.fmtRatio(10.000000000000002, 10)} / ${U.fmtRatio(10.04, 10)}`);
    const rawCmp = decayHtml.match(/(<=|>=|<|>) *(clearLevel|lim\b|limit\b|row\.conc|row\.activity)|1e3 \/ (r\.)?weight_kg/g) || [];
    check('Decay: one concentration (specA0/specAt) for chart, Table A1, Table B and report; every verdict and wait through UTILS.exceeds',
      rawCmp.length === 0 &&
      /const specA0 = weight_kg === null \? null : CALC\.convertActivity\(A0_MBq, 'MBq', 'kBq'\) \/ weight_kg;/.test(decayHtml) &&
      (decayHtml.match(/const tReach = /g) || []).length === 1 && /const tReach = \(start, limit\) => \(UTILS\.exceeds\(start, limit\)/.test(decayHtml) &&
      /const below0 = !UTILS\.exceeds\(specA0, clearLevel\);/.test(decayHtml) && /const ok = !UTILS\.exceeds\(val, lim\);/.test(decayHtml) &&
      /const c0 = specA0, ct = specAt;/.test(decayHtml) && /const c0 = r\.specA0, ct = r\.specAt;/.test(decayHtml) &&
      /const \{ specA0, specAt \} = r;/.test(decayHtml) && (decayHtml.match(/UTILS\.exceeds\(spec(A0|At), clearLevel\) \? 'ABOVE'/g) || []).length === 2,
      rawCmp.join(' '));
    check('Decay: the concentration beside the A1 level is written with fmtRatio against it (10.04 kBq/kg read «10.0» next to «Above»)',
      /fmtSpec\(specA0, clearLevel\)/.test(decayHtml) && /fmtSpec\(specAt, clearLevel\)/.test(decayHtml) &&
      /UTILS\.fmtRatio\(v \/ s, level \/ s\)/.test(decayHtml));
    check('Dose, Effluent and Caregiver verdicts follow the same rule (no strict > 100 %, > 1 or <= crit left)',
      /const cls = UTILS\.exceeds\(pctVal, 100\)/.test(doseHtml) && !/pctVal > 100/.test(doseHtml) &&
      (effluentHtml.match(/UTILS\.exceeds\(res\.fraction_of_criterion, 1\)/g) || []).length === 2 && !/fraction_of_criterion > 1\b/.test(effluentHtml) &&
      /out\.treatment_mSv <= crit \* \(1 \+ 1e-12\)/.test(caregiverJs));
    // Finding 2: one path for the Properties table, counter and CSV
    const indexHtml42 = read('index.html'), es42 = read('js/i18n-es.js');
    check('Properties: the separate ICRP 107 search (no filter, no counter) is gone; searchResults() is the only source of currentData',
      !/searchIcrp107|btnSearchIcrp107/.test(indexHtml42) && /function searchResults\(modality\)/.test(indexHtml42) &&
      (indexHtml42.match(/currentData = /g) || []).length === 1 && /const data = searchResults\(activeModality\);\s*currentData = data;/.test(indexHtml42));
    check('Properties: an empty result caused only by the modality filter says so and widens it on request (Show all modalities → setModality(\'all\'))',
      /activeModality !== 'all' && searchResults\('all'\)\.length/.test(indexHtml42) &&
      /<span>No results with this modality filter:<\/span>/.test(indexHtml42) &&
      /getElementById\('btnAllModalities'\)\.addEventListener\('click', \(\) => setModality\('all'\)\)/.test(indexHtml42) &&
      /function setModality\(modality\)[\s\S]{0,200}classList\.toggle\('active', b\.dataset\.modality === modality\)/.test(indexHtml42));
    check('Spanish catalog: the new texts present, the removed button texts gone',
      /'No results with this modality filter:': 'Sin resultados con este filtro de modalidad:'/.test(es42) &&
      /'Show all modalities': 'Mostrar todas las modalidades'/.test(es42) && /'No results\.': 'Sin resultados\.'/.test(es42) &&
      !/Search in ICRP 107|No results in main database|not loaded yet/.test(es42));
    check('Guides (EN/ES) state the equality rule and the «Show all modalities» offer',
      /counts as \*at or below\* it, whatever unit/.test(read('docs/USER_GUIDE.md')) && /\*\*Show all modalities\*\*/.test(read('docs/USER_GUIDE.md')) &&
      /cuenta como \*en el nivel o por debajo\*/.test(read('docs/USER_GUIDE.es.md')) && /\*\*Mostrar todas las modalidades\*\*/.test(read('docs/USER_GUIDE.es.md')));
  }

  console.log(`\n=== SUMMARY ===\nTotal: ${passed} passed, ${failed} failed`);
  process.exitCode = failed === 0 ? 0 : 1;
}

main().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
