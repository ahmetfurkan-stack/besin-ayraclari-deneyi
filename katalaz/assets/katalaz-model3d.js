// The model window's 3D enzyme: catalase (PDB 1TGU, its four chains and a close-up of the haem's
// iron, the active site) or pepsin (PDB 4PEP, its two lobes and the two aspartates in the cleft), with
// the substrate arriving and the products leaving. The picture follows the tube in focus: working,
// slow (cold), the pocket changed (acid or base) or the chains come apart (heat).
// It draws on its own small canvas, about 30 frames a second, only while it is on screen.
import {
  o as createRoot, ct as reactModule, y as BufferGeometry, v as BufferAttribute,
  Q as SphereGeometry, E as CylinderGeometry, U as MeshStandardMaterial,
} from "./vendor-CbdSFqOy.js";
import { getSceneGeometry as g, getSceneMaterials } from "./katalaz-scenes.js";
import { getPepsinGeometry, PEPSIN_SITE } from "./katalaz-pepsin.js";

const React = reactModule();
const h = React.createElement;
const { useEffect, useRef, useState } = React;

const ATOM = new SphereGeometry(1, 18, 12);
const BOND = new CylinderGeometry(1, 1, 1, 10, 1);
const GREY = new MeshStandardMaterial({ color: "#8d949a", roughness: 0.6, metalness: 0.02 });
const GREY_DARK = new MeshStandardMaterial({ color: "#6d7378", roughness: 0.6, metalness: 0.02 });
const PEPSIN_N = new MeshStandardMaterial({ color: "#d39a4a", roughness: 0.45, metalness: 0.05 });
const PEPSIN_C = new MeshStandardMaterial({ color: "#b9773a", roughness: 0.45, metalness: 0.05 });
const ASP = new MeshStandardMaterial({ color: "#c62828", roughness: 0.3, metalness: 0.1, emissive: "#ff5a36", emissiveIntensity: 0 });
const PEPTIDE = new MeshStandardMaterial({ color: "#f2d16b", roughness: 0.4, metalness: 0.0, transparent: true });

/** The triangles of `geo` whose centre passes `keep`, sharing its vertices. */
function part(geo, keep) {
  const pos = geo.getAttribute("position");
  const idx = geo.getIndex().array;
  const out = [];
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    const x = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
    if (!keep(x)) continue;
    out.push(a, b, c);
    for (const v of [a, b, c]) {
      const q = [pos.getX(v), pos.getY(v), pos.getZ(v)];
      for (let k = 0; k < 3; k++) { if (q[k] < lo[k]) lo[k] = q[k]; if (q[k] > hi[k]) hi[k] = q[k]; }
    }
  }
  const p = new BufferGeometry();
  p.setAttribute("position", pos);
  p.setAttribute("normal", geo.getAttribute("normal"));
  p.setIndex(new BufferAttribute(new Uint32Array(out), 1));
  p.computeBoundingSphere();
  // the box of the triangles kept, not of every vertex the shared attribute holds
  p.userData.mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  return p;
}

let catalaseParts = null;
function catalase() {
  if (catalaseParts) return catalaseParts;
  const m = getSceneMaterials();
  const inside = (x) => x < 0.15;
  const near = (x) => x >= 0.15;
  const chains = ["A", "B", "C", "D"].map((k) => ({ geo: g(`tgu_chain${k}`), mat: m[`chain${k}`] }));
  const haems = [["tgu_hemeC", "hemeC"], ["tgu_hemeN", "hemeN"], ["tgu_hemeO", "hemeO"], ["tgu_hemeFE", "hemeFE"]];
  const small = haems.map(([k, mk]) => ({ geo: part(g(k), inside), mat: m[mk] }));
  const close = haems.map(([k, mk]) => ({ geo: part(g(k), near), mat: m[mk] }));
  close.push({ geo: g("tgu_bonds"), mat: m.hemeBond });
  // the close-up's iron: the centre of the iron part near the middle of the close-up
  const feAt = close[3].geo.userData.mid;
  const ringAt = close[0].geo.userData.mid;
  const glow = m.hemeFE.clone();
  glow.emissive.set("#ff7a2a");
  glow.emissiveIntensity = 0;
  close[3].mat = glow;
  catalaseParts = { chains, small, close, feAt, ringAt, glow, atomO: m.atomO, atomH: m.atomH, bond: m.covBond };
  return catalaseParts;
}

/** A ball-and-stick molecule: atoms [x, y, z, r, material], bonds between atom indices. */
function molecule(atoms, bonds, bondMat, key, ref) {
  const kids = atoms.map(([x, y, z, r, mat], i) =>
    h("mesh", { key: `a${i}`, geometry: ATOM, material: mat, position: [x, y, z], scale: [r, r, r], dispose: null }),
  );
  bonds.forEach(([i, j], n) => {
    const a = atoms[i], b = atoms[j];
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len = Math.hypot(d[0], d[1], d[2]);
    // a cylinder stands along y: turn it about z onto the bond (the molecules here lie in the x-y plane)
    const ang = Math.atan2(d[1], d[0]) - Math.PI / 2;
    kids.push(h("mesh", {
      key: `b${n}`, geometry: BOND, material: bondMat, dispose: null,
      position: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      rotation: [0, 0, ang], scale: [0.018, len, 0.018],
    }));
  });
  return h("group", { key, ref }, kids);
}

const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const seg = (p, a, b) => ease((p - a) / (b - a));

/** Where everything is at phase p of one cycle, for catalase. */
function poseCatalase(r, s, p, t, still) {
  const C = r.cat;
  const fits = s.shape === "working" || s.shape === "slow";
  const gone = s.shape === "unfolded";
  const changed = s.shape === "acid" || s.shape === "base";
  // the protein turns slowly; heat pulls its four chains apart
  if (r.protein) r.protein.rotation.y = still ? 0.5 : t * 0.25;
  r.chains.forEach((c, i) => {
    if (!c) return;
    const dir = [[-1, 1, 0.4], [1, 1, -0.4], [-1, -1, -0.4], [1, -1, 0.4]][i];
    const k = gone ? 0.16 : changed ? 0.03 : 0;
    const wob = gone && !still ? 0.02 * Math.sin(t * 3 + i) : 0;
    c.position.set(dir[0] * (k + wob), dir[1] * (k + wob), dir[2] * (k + wob));
  });
  // the close-up: an acid or a base tilts the pocket, heat breaks it up
  if (r.close) {
    r.close.rotation.set(changed ? 0.35 : gone ? 0.6 : 0, changed ? -0.45 : gone ? 0.9 : 0, gone ? 0.4 : 0);
    if (changed && !still) r.close.rotation.z = 0.05 * Math.sin(t * 6);
  }
  const site = r.siteAt;
  const start = [site[0] + 1.0, site[1] + 0.55, site[2] + 0.25];
  const stopShort = [site[0] + 0.42, site[1] + 0.12, site[2] + 0.2];
  let stage = "hit";
  if (fits) {
    const inAt = seg(p, 0, 0.3);
    const at = lerp3(start, [site[0] + 0.06, site[1], site[2] + 0.2], inAt);
    const split = seg(p, 0.5, 0.95);
    const showSub = p < 0.5;
    if (r.sub) { r.sub.visible = showSub; r.sub.position.set(at[0], at[1], at[2]); r.sub.rotation.z = (1 - inAt) * 1.2; }
    if (r.o2) {
      r.o2.visible = !showSub;
      const o = lerp3([site[0] + 0.1, site[1] + 0.05, site[2] + 0.25], [site[0] + 0.9, site[1] + 0.62, site[2] + 0.3], split);
      r.o2.position.set(o[0], o[1], o[2]);
    }
    if (r.w1) {
      r.w1.visible = !showSub;
      const w = lerp3([site[0] + 0.1, site[1] - 0.05, site[2] + 0.25], [site[0] + 0.85, site[1] - 0.6, site[2] + 0.3], split);
      r.w1.position.set(w[0], w[1], w[2]);
    }
    if (r.w2) {
      r.w2.visible = !showSub;
      const w = lerp3([site[0] + 0.05, site[1], site[2] + 0.25], [site[0] + 1.05, site[1] - 0.05, site[2] + 0.35], split);
      r.w2.position.set(w[0], w[1], w[2]);
    }
    C.glow.emissiveIntensity = p > 0.28 && p < 0.56 ? 0.9 * Math.sin(((p - 0.28) / 0.28) * Math.PI) : 0;
    stage = p < 0.28 ? "hit" : p < 0.5 ? "bound" : "out";
  } else {
    // it comes close, does not fit, and bounces back out
    const go = p < 0.45 ? seg(p, 0, 0.45) : 1 - seg(p, 0.45, 0.9);
    const at = lerp3(start, stopShort, go);
    if (r.sub) { r.sub.visible = true; r.sub.position.set(at[0], at[1], at[2]); r.sub.rotation.z = p * 4; }
    [r.o2, r.w1, r.w2].forEach((m) => m && (m.visible = false));
    C.glow.emissiveIntensity = 0;
    stage = "bounce";
  }
  return stage;
}

/** Where everything is at phase p of one cycle, for pepsin. */
function posePepsin(r, s, p, t, still) {
  const fits = s.shape === "working" || s.shape === "slow";
  const changed = !fits;
  if (r.protein) r.protein.rotation.y = still ? 0 : 0.3 * Math.sin(t * 0.5);
  // away from its pH the cleft closes up and the lobes shift
  if (r.lobeC) {
    r.lobeC.position.set(changed ? 0.05 : 0, changed ? -0.04 : 0, 0);
    r.lobeC.rotation.z = changed ? 0.16 : 0;
  }
  const site = PEPSIN_SITE.site;
  const top = r.peptideTop, bottom = r.peptideBottom;
  let stage = "hit";
  if (fits) {
    const inAt = seg(p, 0, 0.3);
    const x = site[0] + 0.95 * (1 - inAt) + 0.1;
    const split = seg(p, 0.5, 0.95);
    const fade = 1 - seg(p, 0.75, 1);
    if (top) top.position.set(x + split * 0.75, site[1] + split * 0.45, site[2] + 0.34);
    if (bottom) bottom.position.set(x + split * 0.75, site[1] - split * 0.45, site[2] + 0.34);
    PEPTIDE.opacity = fade;
    ASP.emissiveIntensity = p > 0.28 && p < 0.56 ? 0.8 * Math.sin(((p - 0.28) / 0.28) * Math.PI) : 0;
    stage = p < 0.28 ? "hit" : p < 0.5 ? "bound" : "out";
  } else {
    const go = p < 0.45 ? seg(p, 0, 0.45) : 1 - seg(p, 0.45, 0.9);
    const x = site[0] + 0.95 - go * 0.55;
    if (top) top.position.set(x, site[1], site[2] + 0.34);
    if (bottom) bottom.position.set(x, site[1], site[2] + 0.34);
    PEPTIDE.opacity = 1;
    ASP.emissiveIntensity = 0;
    stage = "bounce";
  }
  return stage;
}

function Lights() {
  return h("group", null,
    h("directionalLight", { position: [2, 3, 4], intensity: 2.4 }),
    h("directionalLight", { position: [-3, 1.5, 2], intensity: 1.3 }),
    h("directionalLight", { position: [0.5, -2, 3], intensity: 0.7 }),
    h("directionalLight", { position: [0, 1, -4], intensity: 0.6 }),
  );
}

function CatalaseScene({ refs }) {
  const C = catalase();
  const set = (k, i) => (o) => { if (i === undefined) refs[k] = o; else refs[k][i] = o; };
  refs.chains = refs.chains || [];
  refs.cat = C;
  // the protein's middle, and the close-up's iron placed to the right of it
  const P = [-0.6, 0.1, 0];
  const closeAt = [0.62, 0, 0];
  refs.siteAt = [closeAt[0] + (C.feAt[0] - C.ringAt[0]), closeAt[1] + (C.feAt[1] - C.ringAt[1]), 0.05];
  const O = C.atomO, H = C.atomH, B = C.bond;
  const r = 0.07, rh = 0.045;
  return h("group", { position: [-0.26, 0, 0] },
    h(Lights),
    h("group", { position: [-0.62, 0, 0], ref: set("protein") },
      h("group", { position: [-P[0], -P[1], -P[2]] },
        C.chains.map((c, i) => h("group", { key: i, ref: set("chains", i) },
          h("mesh", { geometry: c.geo, material: refs.gone ? (i % 2 ? GREY : GREY_DARK) : c.mat, dispose: null }))),
        C.small.map((c, i) => h("mesh", { key: `s${i}`, geometry: c.geo, material: refs.gone ? GREY_DARK : c.mat, dispose: null })),
      ),
    ),
    h("group", { position: closeAt, ref: set("close") },
      h("group", { position: [-C.ringAt[0], -C.ringAt[1], -C.ringAt[2]] },
        C.close.map((c, i) => h("mesh", { key: `c${i}`, geometry: c.geo, material: refs.gone ? (i === 3 ? GREY_DARK : GREY) : c.mat, dispose: null })),
      ),
    ),
    // H2O2: O-O with an H on each
    molecule([[-0.06, 0, 0, r, O], [0.06, 0, 0, r, O], [-0.12, 0.08, 0, rh, H], [0.12, -0.08, 0, rh, H]], [[0, 1], [0, 2], [1, 3]], B, "sub", set("sub")),
    molecule([[-0.06, 0, 0, r, O], [0.06, 0, 0, r, O]], [[0, 1]], B, "o2", set("o2")),
    molecule([[0, 0, 0, r, O], [-0.08, -0.06, 0, rh, H], [0.08, -0.06, 0, rh, H]], [[0, 1], [0, 2]], B, "w1", set("w1")),
    molecule([[0, 0, 0, r, O], [-0.08, -0.06, 0, rh, H], [0.08, -0.06, 0, rh, H]], [[0, 1], [0, 2]], B, "w2", set("w2")),
  );
}

function PepsinScene({ refs }) {
  const set = (k) => (o) => { refs[k] = o; };
  const site = PEPSIN_SITE;
  // the protein chain to be cut: eight beads along the cleft, cut between the fourth and the fifth
  const bead = (i) => h("mesh", {
    key: i, geometry: ATOM, material: PEPTIDE, dispose: null,
    position: [0.02 * Math.sin(i * 1.7), (i < 4 ? i + 0.5 : i - 3.5) * 0.075, 0],
    scale: [0.036, 0.036, 0.036],
  });
  return h("group", { position: [-0.32, 0, 0] },
    h(Lights),
    h("group", { ref: set("protein") },
      h("mesh", { geometry: getPepsinGeometry("lobeN"), material: PEPSIN_N, dispose: null }),
      h("group", { ref: set("lobeC") },
        h("mesh", { geometry: getPepsinGeometry("lobeC"), material: PEPSIN_C, dispose: null })),
      [site.asp32, site.asp215].map((a, i) => h("mesh", {
        key: `asp${i}`, geometry: ATOM, material: ASP, dispose: null, position: a, scale: [0.055, 0.055, 0.055],
      })),
    ),
    h("group", { ref: set("peptideTop") }, [0, 1, 2, 3].map(bead)),
    h("group", { ref: set("peptideBottom"), rotation: [0, 0, Math.PI] }, [0, 1, 2, 3].map(bead)),
  );
}

function NoneScene({ refs }) {
  const m = getSceneMaterials();
  const set = (i) => (o) => { refs.free = refs.free || []; refs.free[i] = o; };
  const r = 0.07, rh = 0.045;
  return h("group", null,
    h(Lights),
    [0, 1, 2, 3, 4].map((i) => molecule(
      [[-0.06, 0, 0, r, m.atomO], [0.06, 0, 0, r, m.atomO], [-0.12, 0.08, 0, rh, m.atomH], [0.12, -0.08, 0, rh, m.atomH]],
      [[0, 1], [0, 2], [1, 3]], m.covBond, `f${i}`, set(i))),
  );
}

function poseNone(r, t, still) {
  (r.free || []).forEach((o, i) => {
    if (!o) return;
    const k = still ? 0 : t;
    o.position.set(-0.9 + i * 0.45 + 0.08 * Math.sin(k * 0.7 + i * 2), 0.35 * Math.sin(k * 0.5 + i * 1.3), 0.1 * Math.cos(k * 0.6 + i));
    o.rotation.set(k * 0.4 + i, k * 0.3 + i * 2, k * 0.5);
  });
  return "free";
}

function fitCamera(camera, width, height, w, hgt) {
  const aspect = width / Math.max(1, height);
  const half = Math.tan((camera.fov * Math.PI) / 360);
  const d = Math.max(hgt / 2 / half, w / 2 / (half * aspect)) * 1.06;
  camera.position.set(0, 0.15, d);
  camera.lookAt(0, 0, 0);
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
}

const LABEL = {
  position: "absolute", transform: "translate(-50%, 0)", pointerEvents: "none", whiteSpace: "nowrap",
  font: "600 11px/1.2 system-ui, sans-serif", padding: "2px 6px", borderRadius: "6px",
  background: "rgba(255,255,255,0.86)", color: "#1d2329", boxShadow: "0 1px 2px rgba(0,0,0,0.15)",
};

export default function Model3D(props) {
  const { pepsin, mini, still } = props;
  const wrap = useRef(null);
  const canvas = useRef(null);
  const live = useRef(props);
  live.current = props;
  const [stage, setStage] = useState("hit");
  const [ok, setOk] = useState(true);
  const none = props.shape === "none";
  const gone = props.shape === "unfolded";
  useEffect(() => {
    const el = wrap.current, cv = canvas.current;
    if (!el || !cv) return;
    let root, store, raf = 0, dead = false, onScreen = true, last = 0, size = null, lastStage = "";
    const refs = { gone };
    const t0 = performance.now();
    let phase = 0;
    const measure = () => {
      const r = el.getBoundingClientRect();
      return { width: Math.max(1, Math.round(r.width)), height: Math.max(1, Math.round(r.height)), top: 0, left: 0 };
    };
    const frame = (now) => {
      raf = 0;
      if (dead || !store) return;
      const s = live.current;
      const dt = Math.min(0.1, (now - last) / 1000);
      if (now - last >= 32 || s.still) {
        last = now;
        const t = (now - t0) / 1000;
        const cycle = (pepsin ? 5 : 3.2) / Math.max(0.2, Math.min(1, s.speed || 0));
        phase = s.still ? 0.4 : (phase + dt / Math.min(12, cycle)) % 1;
        const st = none ? poseNone(refs, t, s.still) : pepsin ? posePepsin(refs, s, phase, t, s.still) : poseCatalase(refs, s, phase, t, s.still);
        if (st !== lastStage) { lastStage = st; setStage(st); }
        const S = store.getState();
        S.gl.render(S.scene, S.camera);
      }
      if (!s.still && onScreen && document.visibilityState === "visible") raf = requestAnimationFrame(frame);
    };
    const kick = () => { if (!raf && !dead) raf = requestAnimationFrame(frame); };
    (async () => {
      try {
        root = createRoot(cv);
        size = measure();
        await root.configure({
          size, dpr: Math.min(2, window.devicePixelRatio || 1), frameloop: "never",
          camera: { fov: 30, near: 0.05, far: 20, position: [0, 0, 5] },
          gl: { antialias: true, alpha: true, powerPreference: "low-power" },
        });
        if (dead) { root.unmount(); return; }
        store = root.render(h(none ? NoneScene : pepsin ? PepsinScene : CatalaseScene, { refs }));
        const S = store.getState();
        fitCamera(S.camera, size.width, size.height, pepsin ? 2.0 : 3.0, pepsin ? 1.35 : 1.6);
        kick();
      } catch (err) {
        setOk(false);
      }
    })();
    const ro = new ResizeObserver(() => {
      if (!root || !store) return;
      size = measure();
      root.configure({ size });
      fitCamera(store.getState().camera, size.width, size.height, pepsin ? 2.0 : 3.0, pepsin ? 1.35 : 1.6);
      kick();
    });
    ro.observe(el);
    const io = new IntersectionObserver((e) => { onScreen = e.some((x) => x.isIntersecting); kick(); });
    io.observe(el);
    const vis = () => kick();
    document.addEventListener("visibilitychange", vis);
    live.kick = kick;
    return () => {
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      document.removeEventListener("visibilitychange", vis);
      try { root && root.unmount(); } catch {}
    };
    // a new enzyme, or chains turning grey, builds the scene again
  }, [pepsin, gone, none]);
  useEffect(() => { live.kick && live.kick(); });
  if (!ok) return props.fallback || null;
  const L = props.labels || {};
  const changed = props.shape !== "working" && props.shape !== "slow";
  const box = h("div", {
    ref: wrap,
    style: { position: "relative", width: "100%", aspectRatio: mini ? "240 / 146" : "16 / 10", maxHeight: mini ? 200 : 240, minHeight: 64, borderRadius: 8, overflow: "hidden",
      background: "radial-gradient(120% 100% at 30% 30%, #f7f9fb 0%, #e3e9ee 100%)" },
    role: "img", "aria-label": props.ariaLabel,
  },
    h("canvas", { ref: canvas, style: { position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" } }),
    !mini && !none && h("div", { style: { ...LABEL, transform: "none", left: 6, bottom: 6 } }, L.enzyme),
    !mini && h("div", { style: { ...LABEL, transform: "none", right: 6, top: 6, background: changed ? "rgba(255,226,218,0.95)" : LABEL.background } }, L.site),
  );
  if (mini) return box;
  // what is happening now, under the picture: 1 collision, 2 bound, 3 products out (or: did not fit)
  return h("div", { style: { display: "grid", gap: 4, minWidth: 0 } },
    box,
    !still && !none && h("div", { style: { font: "600 12px/1.3 system-ui, sans-serif", color: "inherit", opacity: 0.85, minHeight: "1.3em" } }, (L.stage || {})[stage]),
  );
}
