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
| [Rapier](https://github.com/dimforge/rapier) (`rapier3d-compat`) | 0.21.0 | physics, wheels, falling bodies | Apache-2.0 |
| [N8AO](https://github.com/N8python/n8ao) | 2.1.2 | soft shade in corners | CC0 |

## What was looked at, and why it was or was not used

Checked on 30 December 2026: licence, last change and size of each project.

| Technology | Licence | State | Decision |
|---|---|---|---|
| [three.js](https://github.com/mrdoob/three.js) | MIT | changed daily | **Used.** Starts with one command, nothing to install |
| three.js with WebGPU | MIT | works in newer browsers | Not yet: cannot be tested on the building machine, which has no graphics card |
| [Rapier](https://github.com/dimforge/rapier) | Apache-2.0 | active; the old `rapier.js` project is closed and lives on here | **Used**, newest version: small, wheels built in |
| [Babylon.js](https://github.com/BabylonJS/Babylon.js) | Apache-2.0 | active | As good as three.js for this; a change would bring no better picture |
| [Godot](https://github.com/godotengine/godot) | MIT | active, 2 GB | A complete new start; its browser version draws less than what is here |
| [Bevy](https://github.com/bevyengine/bevy) | MIT or Apache-2.0 | active | The same, and it must be compiled |
| Unreal Engine 5 | own licence | active | Best light and biggest worlds, but a very heavy install and a strong computer |
| [Jolt Physics](https://github.com/jrouwe/JoltPhysics) | MIT | active | A good second choice; its browser build is much larger |
| [Bullet](https://github.com/bulletphysics/bullet3) | zlib | few changes | Older than Rapier and Jolt |
| [Recast Navigation](https://github.com/recastnavigation/recastnavigation) | zlib | active | Not needed: people follow the plan of the streets |
| [SUMO](https://github.com/eclipse-sumo/sumo) | EPL-2.0 | active | Only the public idea: cars follow each other by the "intelligent driver model" (Treiber, 2000). Written new here |
| [CARLA](https://github.com/carla-simulator/carla) | MIT | active, 3 GB | Only the idea of lanes with points and rules at crossings. No code |
| [CesiumJS](https://github.com/CesiumGS/cesium), OpenStreetMap | Apache-2.0; ODbL | active | Not used: this city is invented, and map data has its own sharing rules |
| [CityEngine SDK](https://github.com/Esri/cityengine-sdk) | Apache-2.0 | active | Needs a paid program |
| [realism-effects](https://github.com/0beqz/realism-effects) | MIT | no change since February 2024 | Not used. The smooth edges here are our own code, made the well-known way |
| [glTF](https://github.com/KhronosGroup/glTF), Blender, Poly Haven, ambientCG | open; GPL; CC0; CC0 | active | glTF, Blender and Poly Haven are used |
| Other open-world browser projects (Leonida, Kinema) | MIT | | Only read, to compare. No code, names or files taken |
