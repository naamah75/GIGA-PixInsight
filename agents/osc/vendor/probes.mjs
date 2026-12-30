// Adapted from mxcoppell/pixinsight-connector 494fe69, MIT, see LICENSE-connector.txt.
import {GAIA_RELEASES as RELEASE_TABLE} from './gaia-releases.mjs';
const toPixPath = s => s.replaceAll('\\','/');
const GAIA_RELEASES = ['DR4/SP','DR3/SP','DR4','DR3','EDR3','DR2','DR4/PT']
  .map((name) => [name, RELEASE_TABLE.find((r) => r.name === name).id]);
const XTERMINATORS = ['BlurXTerminator', 'NoiseXTerminator', 'StarXTerminator'];

const LOG_LINES_PJSR = `
  function logLines(t) {
    return String(t).replace(/<[^>]+>/g, " ").split(/\\r?\\n/).map(function (s) {
      return s.replace(/^\\s*\\[\\d{4}-\\d\\d-\\d\\d \\d\\d:[0-9]{2}:[0-9]{2}\\]\\s?/, "").replace(/\\s+$/, "");
    }).filter(function (s) { return s.length > 0; });
  }
`;

export function gaiaPjsr(ra, dec) {
  return `(function () {
  ${LOG_LINES_PJSR}
  var out = { pixinsight: null, installed: typeof Gaia === "function", releases: [], search: null };
  try {
    out.pixinsight = CoreApplication.versionMajor + "." + CoreApplication.versionMinor + "." + CoreApplication.versionRelease;
  } catch (e) {}
  if (!out.installed) return JSON.stringify(out);
  var rels = ${JSON.stringify(GAIA_RELEASES)};
  var firstValid = null, firstId = null;
  for (var i = 0; i < rels.length; i++) {
    var id = typeof rels[i][1] === "string" ? Gaia[rels[i][1]] : rels[i][1];
    if (id === undefined) continue;
    var g = new Gaia;
    g.command = "get-info";
    g.dataRelease = id;
    var ok = false, err = null;
    // A release with no files prints "No database files have been selected" as a console error.
    console.beginLog();
    try { ok = g.executeGlobal(); } catch (e) { err = String(e && e.message ? e.message : e); }
    var errLines = logLines(console.endLog()).filter(function (s) { return /^\\*\\*\\* Error/.test(s); });
    if (err === null && errLines.length) err = errLines.join(" ; ");
    var files = [];
    for (var j = 0; j < g.databaseFilePaths.length; j++) {
      var f = g.databaseFilePaths[j];
      files.push(String(f && f.length !== undefined && typeof f !== "string" ? f[0] : f));
    }
    out.releases.push({ release: rels[i][0], ok: ok, error: err, valid: !!g.isValid, files: files,
      magnitudeLow: g.databaseMagnitudeLow, magnitudeHigh: g.databaseMagnitudeHigh,
      meanSpectra: !!g.databaseHasMeanSpectrumData, spectrumStartNm: g.databaseSpectrumStart,
      spectrumStepNm: g.databaseSpectrumStep, spectrumCount: g.databaseSpectrumCount });
    if (g.isValid && firstValid === null) { firstValid = i; firstId = id; }
  }
  if (firstValid !== null) {
    var s = new Gaia;
    s.command = "search"; s.dataRelease = firstId;
    s.centerRA = ${Number(ra)}; s.centerDec = ${Number(dec)}; s.radius = 0.1;
    s.magnitudeLow = -2; s.magnitudeHigh = 14; s.generateTextOutput = false; s.verbosity = 0;
    var t0 = Date.now(), sok = false, serr = null;
    console.beginLog();
    try { sok = s.executeGlobal(); } catch (e) { serr = String(e && e.message ? e.message : e); }
    var sErrLines = logLines(console.endLog()).filter(function (x) { return /^\\*\\*\\* Error/.test(x); });
    if (serr === null && sErrLines.length) serr = sErrLines.join(" ; ");
    out.search = { release: rels[firstValid][0], ok: sok, error: serr, sources: s.sources.length, ms: Date.now() - t0 };
  }
  return JSON.stringify(out);
})()`;
}

export function marsPjsr(files, ra, dec) {
  return `(function () {
  ${LOG_LINES_PJSR}
  if (typeof MultiscaleGradientCorrection !== "function") return JSON.stringify({ installed: false, runs: [] });
  var files = ${JSON.stringify(files.map((f) => toPixPath(f)))};
  var ids = function () { return ImageWindow.windows.map(function (x) { return x.mainView.id; }); };
  var before = ids();
  var w = new ImageWindow(512, 512, 3, 32, true, true, "GigaProbe_mars");
  var v = w.mainView, runs = [];
  try {
    var s = 10 / 3600, m = new Matrix(2, 2);
    m.at(0, 0, -s); m.at(0, 1, 0); m.at(1, 0, 0); m.at(1, 1, -s);
    v.setPropertyValue("PCL:AstrometricSolution:ProjectionSystem", "Gnomonic");
    v.setPropertyValue("PCL:AstrometricSolution:ReferenceCelestialCoordinates", new Vector([${Number(ra)}, ${Number(dec)}]));
    v.setPropertyValue("PCL:AstrometricSolution:ReferenceImageCoordinates", new Vector([256, 256]));
    v.setPropertyValue("PCL:AstrometricSolution:LinearTransformationMatrix", m);
    v.setPropertyValue("PCL:AstrometricSolution:ReferenceNativeCoordinates", new Vector([0, 90]));
    v.setPropertyValue("PCL:AstrometricSolution:CelestialPoleNativeCoordinates", new Vector([180, ${Number(dec)}]));
    v.setPropertyValue("Observation:CelestialReferenceSystem", "ICRS");
    v.setPropertyValue("Observation:Equinox", 2000.0);
    w.regenerateAstrometricSolution();
    var three = function (x) { return new Vector([x, x, x]); };
    for (var i = 0; i < files.length; i++) {
      v.beginProcess(); v.image.fill(0.01); v.endProcess();
      // MGC consumes the SPFC properties, so they are set again for every run.
      v.setPropertyValue("PCL:SPFC:ScaleFactors", three(1e-3));
      v.setPropertyValue("PCL:SPFC:FWHMx", three(3));
      v.setPropertyValue("PCL:SPFC:FWHMy", three(3));
      v.setPropertyValue("PCL:SPFC:Sigmas", three(1e-5));
      v.setPropertyValue("PCL:SPFC:Counts", three(100));
      v.setPropertyValue("PCL:SPFC:NormalizationFactor", 1.0);
      v.setPropertyValue("PCL:SPFC:Version", "1.0");
      var P = new MultiscaleGradientCorrection;
      P.useMARSDatabase = true;
      P.showGradientModel = false;
      P.marsDatabaseFiles = [[true, files[i]]];
      processEvents();
      console.beginLog();
      var ok = false, err = null;
      try { ok = P.executeOn(v); } catch (e) { err = String(e && e.message ? e.message : e); }
      var kept = logLines(console.endLog()).filter(function (s) {
        return /reference image\\(s\\) available|^Filter identifier|^Number of integrated images|^\\*\\*\\* Error/.test(s);
      });
      runs.push({ file: files[i], ok: ok, error: err, log: kept });
    }
  } finally {
    ImageWindow.windows.forEach(function (x) {
      if (before.indexOf(x.mainView.id) < 0 && /^GigaProbe_(xt|mars)(_stars)?$/.test(x.mainView.id)) x.forceClose();
    });
  }
  return JSON.stringify({ installed: true, runs: runs });
})()`;
}

export function xterminatorsPjsr() {
  return `(function () {
  ${LOG_LINES_PJSR}
  var names = ${JSON.stringify(XTERMINATORS)}, out = [];
  var w = null;
  // StarXTerminator opens a <view>_stars window; every window this probe creates is closed.
  var ids = function () { return ImageWindow.windows.map(function (x) { return x.mainView.id; }); };
  var before = ids();
  try {
    for (var i = 0; i < names.length; i++) {
      var C = globalThis[names[i]];
      if (typeof C !== "function") { out.push({ name: names[i], installed: false }); continue; }
      if (w === null) {
        w = new ImageWindow(64, 64, 3, 32, true, true, "GigaProbe_xt");
        w.mainView.beginProcess(); w.mainView.image.fill(0.01); w.mainView.endProcess();
      }
      processEvents();
      console.beginLog();
      var ok = false, err = null;
      try { ok = new C().executeOn(w.mainView); } catch (e) { err = String(e && e.message ? e.message : e); }
      var lines = logLines(console.endLog()).filter(function (s) {
        return s.indexOf(names[i]) >= 0 || /ML version|^Using /i.test(s) || /error/i.test(s);
      });
      out.push({ name: names[i], installed: true, ok: ok, error: err, log: lines });
    }
  } finally {
    ImageWindow.windows.forEach(function (x) {
      if (before.indexOf(x.mainView.id) < 0 && /^GigaProbe_(xt|mars)(_stars)?$/.test(x.mainView.id)) x.forceClose();
    });
  }
  return JSON.stringify(out);
}).call(this)`;
}


export function interpretMarsRun(run) {
  const text = (run.log || []).join('\n');
  const count = [...text.matchAll(/(\d+) reference image\(s\) available/g)].map((m) => Number(m[1]));
  // One search per colour filter; the least-covered filter decides.
  const referenceImages = count.length ? Math.min(...count) : null;
  let status;
  if (/does not exist/i.test(text)) status = 'missing';
  else if (/Invalid or corrupted XMARS file/i.test(text)) status = 'corrupt';
  else if (referenceImages !== null) status = 'readable';
  else status = 'unknown';
  const errors = (run.log || []).filter((l) => /^\*\*\* Error/.test(l));
  if (run.error) errors.push(run.error);
  return { file: run.file, status, referenceImages, errors };
}

// One XTerminator probe -> version, ML model version and device, each null when not printed.
export function interpretXterminator(p) {
  if (!p.installed) return { name: p.name, installed: false };
  const text = (p.log || []).join('\n');
  const ver = text.match(new RegExp(`${p.name}\\s+v?([\\d.]+)`));
  const ml = text.match(/ML version\s+([\d.]+)/i);
  const dev = text.match(/Using\s+(gpu|cpu)/i);
  return {
    name: p.name,
    installed: true,
    ran: p.ok === true,
    version: ver ? ver[1] : null,
    mlVersion: ml ? ml[1] : null,
    device: dev ? dev[1].toLowerCase() : null,
    log: p.log || [],
    ...(p.error ? { error: p.error } : {}),
  };
}
