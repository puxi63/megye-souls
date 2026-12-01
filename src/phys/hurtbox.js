// Hurtboxes (TERV 4.1/11, B3.2; GM 4.2): a humanoid has 3 capsules — head sphere r 0.13, torso r 0.22, legs r 0.16 —
// bound to bones; ENEMIES get 2 extra arm capsules (r 0.08) against the player's blows, the player keeps 3 (fairness).
//
//   const hb = createHurtbox({ height: 1.85, arms: true });
//   hb.fromTransform(x, y, z, yaw);   // procedural layout from the actor root (W-06 capsule dummy; yaw 0 faces −Z)
//   hb.fromBones(bones);              // bone-bound: bones = { head, neck, chest, hips, foot_l, foot_r, upperarm_l, hand_l, … }
//                                     //   each { x, y, z } in world space (W-04 animator / W-08a actor)
//   hb.caps   Float64Array, 7 per capsule: ax, ay, az, bx, by, bz, r   (a sphere has a == b)
//   hb.parts  ['legs', 'torso', 'head', 'arm_l', 'arm_r']   hb.count   hb.bound = [cx, cy, cz, r]
//   hb.lowestY / hb.topY            for the low-target rule (JK-13) and lock-on points
export const HURTBOX = Object.freeze({ head: 0.13, torso: 0.22, legs: 0.16, arm: 0.08, refHeight: 1.85 });

/** Procedural layout for a standing humanoid of height H (root at the feet, facing −Z): [part, a, b, r]. */
function layout(H, arms) {
  const k = H / HURTBOX.refHeight;
  const L = [
    ['legs', [0, HURTBOX.legs, 0], [0, 0.47 * H, 0], HURTBOX.legs],
    ['torso', [0, 0.52 * H, 0], [0, 0.76 * H, 0], HURTBOX.torso],
    ['head', [0, 0.915 * H, 0], [0, 0.915 * H, 0], HURTBOX.head],
  ];
  if (arms) {
    L.push(['arm_l', [-0.22 * k, 0.79 * H, 0], [-0.3 * k, 0.47 * H, -0.08 * k], HURTBOX.arm]);
    L.push(['arm_r', [0.22 * k, 0.79 * H, 0], [0.3 * k, 0.47 * H, -0.08 * k], HURTBOX.arm]);
  }
  return L;
}

export function createHurtbox({ height = HURTBOX.refHeight, arms = false, radiusScale = 1 } = {}) {
  return makeHurtbox(layout(height, arms), { height, arms, radiusScale });
}

function makeHurtbox(L, { height, arms, radiusScale }) {
  const count = L.length;
  const caps = new Float64Array(count * 7);
  const parts = L.map((l) => l[0]);
  const bound = new Float64Array(4);
  const hb = {
    caps,
    parts,
    count,
    bound,
    height,
    arms,
    lowestY: 0,
    topY: 0,

    /** Procedural pose from the root transform (feet point, yaw about +Y; yaw 0 faces −Z). */
    fromTransform(x, y, z, yaw = 0) {
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      for (let i = 0; i < count; i++) {
        const [, a, b, r] = L[i];
        const o = i * 7;
        caps[o] = x + a[0] * c + a[2] * s;
        caps[o + 1] = y + a[1];
        caps[o + 2] = z - a[0] * s + a[2] * c;
        caps[o + 3] = x + b[0] * c + b[2] * s;
        caps[o + 4] = y + b[1];
        caps[o + 5] = z - b[0] * s + b[2] * c;
        caps[o + 6] = r * radiusScale;
      }
      hb.updateBound();
      return hb;
    },

    /**
     * Bone-bound pose: torso spine→neck (or hips→chest), legs hips→between the feet (lifted by the radius), head
     * sphere above the head bone along neck→head, arms upperarm→hand. Missing bones keep the previous values.
     */
    fromBones(B) {
      let o = 0;
      const set = (i, ax, ay, az, bx, by, bz) => {
        o = i * 7;
        caps[o] = ax; caps[o + 1] = ay; caps[o + 2] = az; caps[o + 3] = bx; caps[o + 4] = by; caps[o + 5] = bz;
        caps[o + 6] = L[i][3] * radiusScale;
      };
      const hips = B.hips;
      if (hips && B.foot_l && B.foot_r) {
        set(0, hips.x, hips.y, hips.z, (B.foot_l.x + B.foot_r.x) / 2, (B.foot_l.y + B.foot_r.y) / 2 + HURTBOX.legs, (B.foot_l.z + B.foot_r.z) / 2);
      }
      const t0 = B.spine || hips;
      const t1 = B.neck || B.chest;
      if (t0 && t1) set(1, t0.x, t0.y, t0.z, t1.x, t1.y, t1.z);
      if (B.head) {
        const n = B.neck || B.chest || B.head;
        let dx = B.head.x - n.x, dy = B.head.y - n.y, dz = B.head.z - n.z;
        const l = Math.hypot(dx, dy, dz);
        if (l > 1e-6) {
          dx /= l; dy /= l; dz /= l;
        } else {
          dx = 0; dy = 1; dz = 0;
        }
        const lift = 0.09 * (height / HURTBOX.refHeight);
        const hx = B.head.x + dx * lift, hy = B.head.y + dy * lift, hz = B.head.z + dz * lift;
        set(2, hx, hy, hz, hx, hy, hz);
      }
      if (arms) {
        if (B.upperarm_l && B.hand_l) set(3, B.upperarm_l.x, B.upperarm_l.y, B.upperarm_l.z, B.hand_l.x, B.hand_l.y, B.hand_l.z);
        if (B.upperarm_r && B.hand_r) set(4, B.upperarm_r.x, B.upperarm_r.y, B.upperarm_r.z, B.hand_r.x, B.hand_r.y, B.hand_r.z);
      }
      hb.updateBound();
      return hb;
    },

    /** Bounding sphere of all capsules (cheap reject in the sweep) and the vertical extent. */
    updateBound() {
      let cx = 0, cy = 0, cz = 0;
      for (let i = 0; i < count; i++) {
        const o = i * 7;
        cx += caps[o] + caps[o + 3];
        cy += caps[o + 1] + caps[o + 4];
        cz += caps[o + 2] + caps[o + 5];
      }
      cx /= count * 2; cy /= count * 2; cz /= count * 2;
      let r = 0;
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < count; i++) {
        const o = i * 7;
        const rr = caps[o + 6];
        r = Math.max(r, Math.hypot(caps[o] - cx, caps[o + 1] - cy, caps[o + 2] - cz) + rr, Math.hypot(caps[o + 3] - cx, caps[o + 4] - cy, caps[o + 5] - cz) + rr);
        lo = Math.min(lo, caps[o + 1] - rr, caps[o + 4] - rr);
        hi = Math.max(hi, caps[o + 1] + rr, caps[o + 4] + rr);
      }
      bound[0] = cx; bound[1] = cy; bound[2] = cz; bound[3] = r;
      hb.lowestY = lo;
      hb.topY = hi;
    },
  };
  return hb;
}

/**
 * A hurtbox from explicit capsules (non-humanoids: the crawling hand 2, the boss 6 — GM 4.2). defs: [{ part, a: [x, y, z],
 * b: [x, y, z], r }] in root space (feet point, facing −Z); place it with fromTransform (fromBones is humanoid-only).
 */
export function createCustomHurtbox(defs, { radiusScale = 1 } = {}) {
  const L = defs.map((d) => [d.part, d.a, d.b, d.r]);
  const height = Math.max(...defs.map((d) => Math.max(d.a[1], d.b[1]) + d.r));
  return makeHurtbox(L, { height, arms: false, radiusScale });
}
