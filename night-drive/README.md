# Night Drive

A car drives at night through Port Solvane, a made-up city by the ocean, on a straight road
that never ends. Built with three.js; everything is made of colored boxes.

Start it (needs [Node.js](https://nodejs.org), nothing else to install):

    node start.js

It opens in your browser at http://localhost:5180/. Press Ctrl + C to stop it.

| File | What it holds |
|---|---|
| `public/src/main.js` | light, camera, speed, and the loop that runs everything |
| `public/src/car.js` | the car |
| `public/src/world.js` | road, city, palms, beach, ocean, and how the road goes on forever |
| `tests/check.js` | checks that everything still works (needs Playwright) |
| `public/lib/` | three.js 0.188.0, unchanged, with its license |
