# Night Drive

A car drives at night through Port Solvane, a made-up city by the ocean, on a straight road
that never ends. Built with three.js. The
cars, hotels, palms and street lights are 3D models made by a Blender script.

Start it (needs [Node.js](https://nodejs.org), nothing else to install):

    node start.js

It opens in your browser at http://localhost:5180/. Press Ctrl + C to stop it.

The panel in the corner shows draw calls and frames per second. Its button switches between
drawing every thing one by one and drawing each kind in one go. Press H to hide or show it.

It starts at night. The button "Switch to sunset" (or the key N) changes the time of day.
Sunset needs one free file that is not in the repository: open
https://polyhaven.com/a/noordhoek_sunset, choose **4K** and **HDR**, and put the downloaded
`noordhoek_sunset_4k.hdr` in the folder `public/sky`. Without it, the scene simply stays at night.

It has just rained: the road is wet, and a police helicopter follows you. Every 960 m the
car jumps over an open drawbridge. Speed: arrow up / arrow down (or W / S), or the two
buttons, from 29 to 209 km/h. On the way to the bridge the car speeds up by itself.

To build the models again after changing the script (needs Blender; only for changing models):

    blender --background --python blender/build_models.py

| File | What it holds |
|---|---|
| `blender/build_models.py` | builds all models and exports them as GLB |
| `public/models/materials.json` | color, roughness, metalness and glow of every material (Blender and the scene both read it) |
| `public/src/main.js` | camera, speed, and the loop that runs everything |
| `public/src/street.js` | palms, lights, parked cars, buildings, windows, and how the street goes on forever |
| `public/src/ground.js` | road, sidewalks, beach, ocean |
| `public/src/textures.js` | normal maps, made in code from height maps |
| `public/src/materials.js` | PBR materials, street lamp light, and hiding the pattern repeat |
| `public/src/sky.js` | night and sunset: background, reflections, brightness, finding the sun |
| `public/src/sun.js` | sun and moon light with shadows that follow the car |
| `public/src/police.js` | the two police cars that chase you |
| `public/src/mirror.js` | draws the scene mirrored at the road, for the reflections (`ground.js` blurs them; the puddle map is in `textures.js`) |
| `public/src/helicopter.js` | the police helicopter and its searchlight |
| `public/src/beams.js` | light you can see in the fog: searchlight and street lamps |
| `public/src/motion.js` | motion blur, the last effect |
| `public/src/bridge.js` | the drawbridge and the jump |
| `public/src/car.js`, `models.js`, `stats.js`, `config.js` | the driving car, loading models, the numbers panel, shared sizes |
| `tests/check.js`, `tests/check-light.js`, `tests/check-wet.js` | check that everything still works (need Playwright) |
| `public/lib/` | three.js 0.188.0, unchanged, with its license |
