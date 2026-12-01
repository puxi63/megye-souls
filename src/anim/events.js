// Clip events and their agreement with the frame tables (TERV 7.5/5, 4.1, 4.4, 4.9; JK-18). The combat code
// (W-06) keeps the authoritative S / A / R / RC / CH numbers in src/data/frames.js; the clips carry the same moments
// as events, and the QA (qa/anim) plus the editor (tools/animedit) check that they agree frame-exactly.
//
// Event frame = animation frame counted from the press (f0 = the step in which the action starts; the frame-0
// events fire in that step). With S = startup, A = active, R = recovery, RC / CH = roll-cancel / chain after the end
// of the active phase (TERV 4.1/2):
//   hitOn = S · hitOff = S + A · cancel = S + A + RC · chain = S + A + CH · end = S + A + R
//   trailOn and the swish sfx = S − 2 (4.9 sound layer 1) · trailOff = S + A + 5 (4.9 visual) · smear = S (JK-18/2)

/** Event types the runtime and the editor know, with a short meaning (the editor shows these). */
export const EVENT_TYPES = Object.freeze({
  blendIn: 'blend into this clip over `frames` frames (attacks ≤ 3, roll 2)',
  sfx: 'sound cue `id`',
  trailOn: 'blade trail starts',
  hitOn: 'hitbox `box` active (first contact frame)',
  hitOff: 'hitbox `box` off',
  trailOff: 'blade trail ends',
  smear: 'contact-frame smear (JK-18/2)',
  cancel: 'roll-cancel window opens (`into`)',
  chain: 'chain window opens (`into`)',
  end: 'the action is over (free)',
  iframeOn: 'invulnerable from here',
  iframeOff: 'invulnerable until here',
  armorOn: 'hyper armour from here',
  armorOff: 'hyper armour ends',
  telegraph: 'enemy telegraph cue (glow, sound)',
  stepOn: 'forward step (Lép) starts',
  foot: 'a foot plants (`side` l / r) — footstep sound, dust',
  effect: 'item effect frame (flask f20, athelas f40)',
});

/** The frame of each combat event for a frame-table row { S, A, R, RC?, CH? }. */
export function expectedEvents(row) {
  const S = row.S;
  const A = row.A;
  const out = { hitOn: S, hitOff: S + A, end: S + A + row.R, trailOn: S - 2, trailOff: S + A + 5, smear: S };
  if (row.RC !== undefined && row.RC !== null) out.cancel = S + A + row.RC;
  if (row.CH !== undefined && row.CH !== null) out.chain = S + A + row.CH;
  return out;
}

const REQUIRED = ['hitOn', 'hitOff', 'cancel', 'chain', 'end'];
const OPTIONAL = ['trailOn', 'trailOff', 'smear'];

/**
 * Compares a clip's events with a frame-table row. Returns [{ type, want, got }] for every mismatch (empty = exact).
 * Required: hitOn, hitOff, end and — when the row has them — cancel and chain. trailOn / trailOff / smear are checked
 * when present in the clip (opt.strict: required too). The clip length must equal `end`.
 */
export function checkClipEvents(clipJson, row, { strict = false } = {}) {
  const want = expectedEvents(row);
  const bad = [];
  const firstOf = (type) => {
    const e = (clipJson.events || []).filter((x) => x.type === type);
    return e.length ? e[0].f : null;
  };
  for (const type of [...REQUIRED, ...OPTIONAL]) {
    if (want[type] === undefined) continue;
    const got = firstOf(type);
    if (got === null && OPTIONAL.includes(type) && !strict) continue;
    if (got !== want[type]) bad.push({ type, want: want[type], got });
  }
  if (clipJson.frames !== want.end) bad.push({ type: 'frames', want: want.end, got: clipJson.frames });
  return bad;
}

/**
 * The pose-holding rule of JK-18 as a lint (warnings, the editor shows them):
 *  1. a peak hold of 2–4 f (fast 2, heavy 4) in the last third of the startup;
 *  2. a "smear" event on the contact frame;
 *  3. a follow-through hold of ≥ 2 f right after the contact (within the active phase + 2 f);
 *  4. the recovery starts with easeIn (its first 30 %) and ends with easeOut / smooth into the rest pose.
 * A hold = a key with curve "hold" on any bone; its length = the frames to that bone's next key.
 */
export function lintPoseHolds(clipJson, row, { heavy = false } = {}) {
  const S = row.S;
  const A = row.A;
  const end = S + A + row.R;
  const holds = [];
  const segs = [];
  for (const [bone, list] of Object.entries(clipJson.keys || {})) {
    for (let i = 0; i < list.length - 1; i++) {
      const seg = { bone, f: list[i][0], to: list[i + 1][0], curve: list[i][2] || 'linear' };
      segs.push(seg);
      if (seg.curve === 'hold') holds.push(seg);
    }
  }
  const warn = [];
  const peakLo = Math.floor((S * 2) / 3) - 1;
  const want = heavy ? [3, 4] : [2, 3];
  const peak = holds.find((h) => h.f >= peakLo && h.to <= S && h.to - h.f >= want[0] && h.to - h.f <= 4);
  if (!peak) warn.push(`JK-18/1: no peak hold of ${want[0]}–4 f between f${peakLo} and f${S} (last third of the startup)`);
  if (!(clipJson.events || []).some((e) => e.type === 'smear' && e.f === S)) warn.push(`JK-18/2: no "smear" event at the contact frame f${S}`);
  const follow = holds.find((h) => h.f >= S && h.f <= S + A + 2 && h.to - h.f >= 2);
  if (!follow) warn.push(`JK-18/3: no follow-through hold of ≥ 2 f between f${S} and f${S + A + 2}`);
  const recStart = S + A;
  // the segments covering the first 30 % of the recovery
  const rec = segs.filter((s) => s.to > recStart && s.f <= recStart + Math.ceil(0.3 * (end - recStart)));
  if (rec.length && !rec.some((s) => s.curve === 'easeIn' || s.curve === 'hold')) warn.push('JK-18/4: the recovery does not start with easeIn');
  const last = segs.filter((s) => s.to === end || s.to === clipJson.frames);
  if (last.length && !last.some((s) => s.curve === 'easeOut' || s.curve === 'smooth' || s.curve === 'spline')) warn.push('JK-18/4: the recovery does not end with easeOut / smooth');
  return warn;
}
