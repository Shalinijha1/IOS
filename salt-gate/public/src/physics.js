// A thin layer around the Rapier physics engine (Apache-2.0).
import RAPIER from '../lib/rapier.mjs';
export { RAPIER };
// Who touches whom. member bits: 1 world, 2 cars, 4 people, 8 loose things, 16 the player, 32 body parts
export const G = { world: 1, car: 2, person: 4, prop: 8, player: 16, limb: 32 };
export const groups = (member, filter) => ((member << 16) | filter) >>> 0;
const ALL = 0xffff;

export async function createPhysics() {
  await RAPIER.init({});
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); world.timestep = 1 / 60; world.numSolverIterations = 4;
  const events = new RAPIER.EventQueue(true), owner = new Map(); // collider handle -> the game object it belongs to
  const still = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const P = {
    world, events, owner, RAPIER, hits: [],
    fixedBox(x, y, z, hx, hy, hz, ry = 0, own = null, group = groups(G.world, ALL)) {
      const c = world.createCollider(RAPIER.ColliderDesc.cuboid(Math.max(hx, 0.01), Math.max(hy, 0.01), Math.max(hz, 0.01)).setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(ry / 2), z: 0, w: Math.cos(ry / 2) }).setFriction(0.9).setCollisionGroups(group), still); if (own) owner.set(c.handle, own); return c;
    },
    fixedMesh(v, i) { return world.createCollider(RAPIER.ColliderDesc.trimesh(v, i).setFriction(0.95).setCollisionGroups(groups(G.world, ALL)), still); },
    ray(o, d, max, filter = ALL, skip = null) { const r = new RAPIER.Ray(o, d), h = world.castRayAndGetNormal(r, max, true, undefined, groups(ALL, filter), undefined, skip ?? undefined); return h ? { t: h.timeOfImpact, normal: h.normal, collider: h.collider, own: owner.get(h.collider.handle) } : null; },
    step() {
      world.step(events); P.hits.length = 0;
      events.drainContactForceEvents((e) => { P.hits.push({ a: owner.get(e.collider1()), b: owner.get(e.collider2()), ca: e.collider1(), cb: e.collider2(), force: e.maxForceMagnitude(), dir: e.maxForceDirection() }); });
    },
  };
  return P;
}
