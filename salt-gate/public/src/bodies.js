// Extra moves for people that no recording has: sitting in vehicles, and falling when hit.
import * as THREE from 'three';
import { G, groups } from './physics.js';
import * as L from './layout.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), a = V(0, 0, 0), b = V(0, 0, 0), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qp = new THREE.Quaternion();
export function restPose(p) { for (const n in p.bones) p.bones[n].quaternion.identity(); }
// Turns a bone so that its child lies in the direction d (in the space of the person).
export function aim(p, bone, child, dx, dy, dz) {
  const B = p.bones[bone]; qp.identity(); let o = B.parent; const chain = []; while (o && o.isBone) { chain.unshift(o); o = o.parent; } for (const c of chain) qp.multiply(c.quaternion);
  a.copy(p.bones[child].position).normalize(); b.set(dx, dy, dz).normalize().applyQuaternion(qb.copy(qp).invert()); B.quaternion.setFromUnitVectors(a, b);
}
export function sit(p, kind, steer = 0, t = 0, low = false) { // the group's origin is the seat
  restPose(p); const B = p.bones, bike = kind === 'bike', lean = bike ? 0.55 : kind === 'boat' ? 0.0 : low ? -0.62 : -0.24; B.Hips.position.set(0, 0.10, 0); B.LowerBack.rotation.x = lean * 0.5; B.Spine.rotation.x = lean * 0.35; B.Neck.rotation.x = -lean * 0.4; B.Head.rotation.x = -lean * (low ? 0.75 : 0.35) + Math.sin(t * 0.7) * 0.02; B.Head.rotation.y = -steer * -0.18 + Math.sin(t * 0.31) * 0.06;
  for (const [s, S] of [[1, 'Left'], [-1, 'Right']]) { aim(p, S + 'UpLeg', S + 'Leg', s * (bike ? 0.42 : 0.16), bike ? -0.34 : 0.20, 1); aim(p, S + 'Leg', S + 'Foot', s * (bike ? -0.05 : 0.04), bike ? -1 : -0.72, bike ? -0.62 : 0.70); aim(p, S + 'Foot', S + 'ToeBase', s * 0.1, bike ? -0.2 : 0.25, 1); const w = steer * 0.16 * s; aim(p, S + 'Arm', S + 'ForeArm', s * (bike ? 0.55 : 0.42), bike ? -0.55 : -0.80 + w, bike ? 0.85 : 0.55); aim(p, S + 'ForeArm', S + 'Hand', s * (bike ? 0.10 : -0.28), bike ? -0.22 : 0.32 + w * 2, 1); }
}
// ---------- falling: eleven loose parts joined like a body ----------
const LIMBS = [ // name, bone, from joint, to joint, radius, joined to
  ['hips', 'Hips', 'Hips', 'Spine', 0.13, null], ['chest', 'Spine', 'Spine', 'Neck', 0.14, 'hips'], ['head', 'Neck1', 'Neck1', 'top', 0.095, 'chest'],
  ['armL', 'LeftArm', 'LeftArm', 'LeftForeArm', 0.05, 'chest'], ['handL', 'LeftForeArm', 'LeftForeArm', 'LeftHand', 0.042, 'armL'], ['armR', 'RightArm', 'RightArm', 'RightForeArm', 0.05, 'chest'], ['handR', 'RightForeArm', 'RightForeArm', 'RightHand', 0.042, 'armR'],
  ['legL', 'LeftUpLeg', 'LeftUpLeg', 'LeftLeg', 0.075, 'hips'], ['footL', 'LeftLeg', 'LeftLeg', 'LeftFoot', 0.055, 'legL'], ['legR', 'RightUpLeg', 'RightUpLeg', 'RightLeg', 0.075, 'hips'], ['footR', 'RightLeg', 'RightLeg', 'RightFoot', 0.055, 'legR']];
export class Ragdoll {
  constructor(physics, person, vel) {
    const { world, RAPIER: R } = physics; this.world = world; this.person = person; this.parts = {}; this.age = 0; person.group.updateMatrixWorld(true); const at = (n) => { if (n === 'top') return person.bones.Head.getWorldPosition(V(0, 0, 0)).add(V(0, 0.14, 0)); return person.bones[n].getWorldPosition(V(0, 0, 0)); };
    for (const [name, bone, f, t, r, parent] of LIMBS) { const p = at(f), e = at(t), d = e.clone().sub(p), len = Math.max(0.04, d.length() - r), mid = p.clone().add(e).multiplyScalar(0.5); mid.y = Math.max(mid.y, L.groundHeight(mid.x, mid.z) + r + 0.02); const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize()); const k = 0.75 + mid.y * 0.25;
      const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(mid.x, mid.y, mid.z).setRotation(q).setLinvel(vel.x * k, vel.y * k, vel.z * k).setAngvel({ x: vel.z * 0.5, y: Math.random() * 2 - 1, z: -vel.x * 0.5 }).setLinearDamping(0.15).setAngularDamping(2.2).setCcdEnabled(name === 'chest')); world.createCollider(R.ColliderDesc.capsule(len / 2, r).setMass({ hips: 14, chest: 22, head: 5, armL: 3, armR: 3, handL: 2, handR: 2, legL: 9, legR: 9, footL: 5, footR: 5 }[name]).setFriction(0.9).setCollisionGroups(groups(G.limb, G.world | G.prop)), body);
      const bq = person.bones[bone].getWorldQuaternion(new THREE.Quaternion()); this.parts[name] = { body, bone: person.bones[bone], off: q.clone().invert().multiply(bq), mid, q, len: d.length() };
      if (parent) { const P = this.parts[parent], j = at(f), l1 = j.clone().sub(P.mid).applyQuaternion(P.q.clone().invert()), l2 = j.clone().sub(mid).applyQuaternion(q.clone().invert()), hinge = name.startsWith('foot') || name.startsWith('hand'); let jd; if (hinge) { const ax = V(1, 0, 0).applyQuaternion(person.group.getWorldQuaternion(new THREE.Quaternion())); const a2 = ax.clone().applyQuaternion(q.clone().invert()); jd = R.JointData.revolute(l1, l2, a2); } else jd = R.JointData.spherical(l1, l2); const J = world.createImpulseJoint(jd, P.body, body, true); if (hinge && J.setLimits) J.setLimits(name.startsWith('foot') ? -0.1 : -2.2, name.startsWith('foot') ? 2.2 : 0.1); J.setContactsEnabled(false); } }
  }
  update(dt) { this.age += dt; const g = this.person.group, h = this.parts.hips, t = h.body.translation(), r = h.body.rotation(); g.updateMatrixWorld(); const inv = g.getWorldQuaternion(new THREE.Quaternion()).invert(); for (const n in this.parts) { const p = this.parts[n], q = p.body.rotation(); qa.set(q.x, q.y, q.z, q.w).multiply(p.off); p.world = p.world ?? new THREE.Quaternion(); p.world.copy(inv).multiply(qa); }
    // hips: place; the others: only turn
    a.set(0, -h.len / 2, 0).applyQuaternion(qb.set(r.x, r.y, r.z, r.w)); b.set(t.x + a.x, t.y + a.y, t.z + a.z); g.worldToLocal(b); this.person.bones.Hips.position.copy(b); const done = new Map(); const W = (o) => { if (!o.isBone) return qb.identity().clone(); if (done.has(o)) return done.get(o); return done.set(o, W(o.parent).multiply(o.quaternion).clone()).get(o).clone(); };
    for (const [name] of LIMBS) { const p = this.parts[name], pw = W(p.bone.parent); p.bone.quaternion.copy(pw.invert().multiply(p.world)); done.clear(); } }
  get pos() { return this.parts.hips.body.translation(); }
  get speed() { const v = this.parts.hips.body.linvel(); return Math.hypot(v.x, v.y, v.z); }
  free() { for (const n in this.parts) this.world.removeRigidBody(this.parts[n].body); }
}

// Feet on the real ground, and crouching: after the recorded movement the legs are bent again, so
// that each foot stands on the step or slope below it (two bones, solved with the cosine rule).
const w1 = V(0, 0, 0), w2 = V(0, 0, 0), w3 = V(0, 0, 0), w4 = V(0, 0, 0), pole = V(0, 0, 0), dir = V(0, 0, 0), qw = new THREE.Quaternion(), qr = new THREE.Quaternion(), qf = new THREE.Quaternion();
function turnWorld(bone, from, to) { qr.setFromUnitVectors(from.normalize(), to.normalize()); bone.getWorldQuaternion(qw); qr.multiply(qw); bone.parent.getWorldQuaternion(qw).invert(); bone.quaternion.copy(qw.multiply(qr)); bone.updateWorldMatrix(false, true); }
export function undoLegs(p) { if (!p.legsWere) return; for (const [b, k, v] of p.legsWere) b[k].copy(v); p.legsWere = null; }
export function legs(p, lower, lift, h, crouch = 0, tilt = [0, 0]) { // lower: hips down; lift: [left, right] ground above or below the standing height
  const B = p.bones, keep = (p.legsWere = []), save = (b, k) => keep.push([b, k, b[k].clone()]); save(B.Hips, 'position'); p.group.updateMatrixWorld(true); const goal = [], turn = []; for (const S of ['Left', 'Right']) { goal.push(B[S + 'Foot'].getWorldPosition(V(0, 0, 0))); turn.push(B[S + 'Foot'].getWorldQuaternion(new THREE.Quaternion())); }
  const s = p.group.getWorldScale(w1).y; B.Hips.position.y -= lower / s; if (crouch > 0.01) { for (const [n, r] of [['LowerBack', 0.34], ['Spine', 0.30], ['Neck', -0.22], ['Head', -0.34]]) { save(B[n], 'quaternion'); B[n].rotateX(r * crouch); } B.Hips.position.z -= 0.10 * crouch / s; } B.Hips.updateWorldMatrix(true, true);
  ['Left', 'Right'].forEach((S, i) => { const up = B[S + 'UpLeg'], kn = B[S + 'Leg'], ft = B[S + 'Foot']; for (const b of [up, kn, ft]) save(b, 'quaternion'); goal[i].y += lift[i]; up.getWorldPosition(w1); kn.getWorldPosition(w2); ft.getWorldPosition(w3); const la = w1.distanceTo(w2), lb = w2.distanceTo(w3); dir.subVectors(goal[i], w1); const d = Math.min(la + lb - 0.004, Math.max(0.12, dir.length())); dir.normalize(); pole.subVectors(w2, w1); pole.x += Math.sin(h) * 0.12; pole.z += Math.cos(h) * 0.12; pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const x = (la * la - lb * lb + d * d) / (2 * d), y = Math.sqrt(Math.max(0, la * la - x * x)); w4.copy(w1).addScaledVector(dir, x).addScaledVector(pole, y); turnWorld(up, w2.sub(w1), w4.sub(w1)); kn.getWorldPosition(w2); ft.getWorldPosition(w3); w4.copy(up.getWorldPosition(w1)).addScaledVector(dir, d); turnWorld(kn, w3.sub(w2), w4.sub(w2)); kn.getWorldQuaternion(qw).invert(); qf.setFromAxisAngle(w1.set(Math.cos(h), 0, -Math.sin(h)), tilt[i]).multiply(turn[i]); ft.quaternion.copy(qw.multiply(qf)); ft.updateWorldMatrix(false, true); });
}
