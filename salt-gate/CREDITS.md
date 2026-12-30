# Credits and licences

The city, buildings, traffic cars, boat, motorcycle, helicopter, palms, trees, sounds, music, story and all
code in `public/src` and `tools` were made for this project. All names and brands are made up. Nothing comes
from another game: no files, names, maps, logos or characters.

## Models, pictures and movement by others

| What | From | Licence |
|---|---|---|
| The sports car "Ardent GT" (`assets/cars/hero.glb`) | "Car Concept" by Eric Chadwick, (c) 2024 Darmstadt Graphics Group GmbH, [Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept), made from a public-domain model by Unity Fan | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). **Changed:** logos, plates and wipers taken out, colours replaced, far fewer triangles, parts joined |
| Bodies of the people | [MakeHuman / MPFB](https://github.com/makehumancommunity/mpfb2) base mesh and shapes; clothes and hair cut and shaped from it here | CC0 |
| Movement of the people | CMU motion capture, BVH files by cgspeed | free for all uses; see below |
| Street things: hydrant, bin, bench, barrier, table and chairs, planter, utility box, coffee cart, bags, boxes, lounge chair, bookshelf, floor sign, fern, pot plant | [Poly Haven](https://polyhaven.com) | CC0 |
| Surface pictures: asphalt, pavements, bricks, walls, roofs, sand, grass, floors, bark | [Poly Haven](https://polyhaven.com) | CC0 |

> The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding
> from NSF EIA-0196217.

## Programs used

All are stored in `public/lib` with their licence texts, so nothing is downloaded when you play.

| Name | Version | Used for | Licence |
|---|---|---|---|
| [three.js](https://github.com/mrdoob/three.js) and its add-ons | r0.188 | drawing, sky, glow | MIT |
| [Rapier](https://github.com/dimforge/rapier.js) (`rapier3d-compat`) | 0.21.0 | physics, wheels, falling bodies | Apache-2.0 |
| [N8AO](https://github.com/N8python/n8ao) | 2.1.2 | soft shade in corners | CC0 |

## What was looked at, and why it was or was not used

| Technology | Decision |
|---|---|
| three.js with WebGL 2 | **Used.** Starts with one command, no installing, and the older scene already uses it |
| three.js with WebGPU | Not yet: could not be tested on the building machine, which has no graphics card |
| Unreal Engine 5, Godot 4 | Better light and bigger worlds, but a heavy install and a complete new start |
| Babylon.js | As good as three.js for this, no reason to change |
| Rapier / Jolt | Rapier used: small, has vehicle wheels built in. Jolt is a good second choice |
| Recast navigation | Not needed: people and cars follow the plan of the streets |
| Blender | Used to build and shrink people and models |
| OpenStreetMap | Not used: this city is invented, and the map data has its own sharing rules |
| Other open-world browser projects (Leonida, Kinema; both MIT) | Only read, to compare. No code, names or files taken |
