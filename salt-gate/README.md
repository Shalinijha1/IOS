# Salt Gate

A small open-world game that runs in the browser: a made-up tropical city by the sea. Walk, drive,
ride, sail, fly and swim; work for odd people; get chased by the police. It stands beside the older
*Night Drive* scene and does not change it.

Start it (needs [Node.js](https://nodejs.org), nothing else to install):

    node start.js

It opens in your browser at http://localhost:5280/. Press Ctrl + C to stop it. It uses no internet.
Use a newer Chrome, Edge or Firefox on a computer with a real graphics card.

## Keys

| Key | What it does |
|---|---|
| W A S D, mouse | walk or drive, look around |
| Shift / C | sprint / walk slowly |
| Space | jump, climb over low things; handbrake in a car; up in the helicopter (Shift: down) |
| F | get in or out |
| E | talk, shop, use, next line of a talk |
| V | see through your eyes, or from behind |
| M / P / Esc | map (click to set a route) / phone / pause, settings and save |
| H / R / J / B | horn / radio / taxi work (in a cab) / eat something |

A gamepad works for walking, driving and flying too.

## What is in it

- One district of about 500 x 400 m: beach and pier, hotel street, downtown, park, suburb, works yard,
  marina and helipad, with a skyline that is only for looking at. Five shops and homes can be entered.
- Four story jobs (*First Shift, Night Current, Borrowed Time, Skyline*), and courier, taxi and
  street-race work as often as you like. Twelve small lanterns are hidden.
- Eight kinds of cars, a motorcycle, boats and a helicopter; springs, tyres, drifting, dents, wear.
- About 260 people with a home, a job and free time; they walk, sit, look at the sea, run away, film
  or call the police. Traffic obeys lights and gives way.
- Police with five levels: patrol cars, more cars, road blocks (3), a helicopter (4). Hide to lose them.
- A day of 24 minutes, clouds, rain, wet streets with mirror images, thunder.
- Money, shops, food, clothes, car paint, repair, tuning and selling, a phone, saving and loading.

## What is not in it

No airport, tunnels or motorways; no weapons or fighting; no true ray-traced light (the bounce light,
mirror images and room windows are good tricks); talks are text, not voices; one player only.

## Tests

    node tests/sim.mjs        checks the plan of the city, needs only Node.js
    node tests/play.cjs       plays the game in a real browser, needs Playwright

| Folder or file | What it holds |
|---|---|
| `public/src/layout.js` | the plan: streets, blocks, buildings, places, routes |
| `public/src/city.js`, `ground.js`, `nature.js`, `sky.js` | buildings, ground and sea, plants and street things, sky and weather |
| `public/src/surfaces.js`, `render.js`, `effects.js` | materials and light, the picture, smoke, rain, light beams |
| `public/src/physics.js`, `vehicles.js`, `carbody.js`, `bodies.js` | physics, vehicles, car shapes, sitting and falling |
| `public/src/player.js`, `people.js`, `citizens.js`, `traffic.js`, `police.js` | you, how people look, what people, cars and police do |
| `public/src/missions.js`, `ui.js`, `audio.js`, `main.js` | jobs, screens, sound, and what joins it all |
| `tools/` | Python scripts that made the models (only needed to make them again) |

Who made what, and under which licence: [CREDITS.md](CREDITS.md).
