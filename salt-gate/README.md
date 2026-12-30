# Salt Gate

An open-world game that runs in the browser: a made-up tropical city by the sea and an island with an
airport, joined by a high bridge. Walk, drive,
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
| Shift / C | sprint / crouch (the police see you later) and stand up |
| Space | jump, climb over low things; handbrake in a car; up in the helicopter or plane (Shift: down) |
| F | get in or out |
| E | talk, shop, use, next line of a talk |
| V | see through your eyes, or from behind |
| M / P / Esc | map (click to set a route) / phone / pause, settings and save |
| Mouse wheel, drag | zoom and move the big map |
| H / R / J / B | horn / radio / taxi work (in a cab) / eat something |

A gamepad works for walking, driving and flying too.

## What is in it

- Solenne, the city: beach and pier, hotel street, downtown, park, suburb, works yard, marina, helipad.
- Pelican Key, the island: airport with runway, a night street, gardens, houses, seven villas with pools,
  a hill with a lighthouse, a wetland with reeds, mangroves and a wooden path. The Solenne Bridge (330 m)
  leads there. Together about 1500 x 700 m. The far skyline is only for looking at. Five places can be entered.
- Four story jobs (*First Shift, Night Current, Borrowed Time, Skyline*), and courier, taxi and
  street-race work as often as you like. Twelve small lanterns are hidden.
- Cars, a box truck, a city bus, an ambulance, a motorcycle, boats, a helicopter and a small plane;
  springs, tyres, drifting, dents, wear.
- A bus line with seven stops: wait, ride for $2, or press E at a stop to go straight to another one.
- An ambulance comes for people who are badly hurt. Airliners land and leave. Now and then there is a
  thief to catch.
- About 380 people with a home, a job and free time; they walk, sit, look at the sea, run away, film
  or call the police. Some have work you can watch. Traffic obeys lights, gives way, and
  keeps distance like the programs that plan real roads.
- Police with five levels: patrol cars, more cars, road blocks (3), a helicopter (4). Hide to lose them.
- A day of 24 minutes, clouds, rain, wet streets with mirror images, thunder.
- Feet stand on slopes and steps. Sounds come from the side where they happen: gulls, crickets, voices,
  passing cars, aircraft, thunder.
- Money, shops, food, clothes, car paint, repair, tuning and selling, a phone, saving and loading.

## What is not in it

No tunnels or motorways; no weapons or fighting; no true ray-traced light (the bounce light,
mirror images and room windows are good tricks); talks are text, not voices; one player only.

## Tests

    node tests/sim.mjs        checks the plan of the city, needs only Node.js
    node tests/play.cjs       plays the game in a real browser, needs Playwright
                              (add keys, jobs, world or air for one part only)

| Folder or file | What it holds |
|---|---|
| `public/src/layout.js` | the plan: streets, blocks, buildings, places, routes |
| `public/src/island.js` | the ground of the island, bridge, villas, airport |
| `public/src/services.js`, `craft.js` | buses, ambulance, airliners, thieves; the shapes of big vehicles and aircraft |
| `public/src/city.js`, `ground.js`, `nature.js`, `sky.js` | buildings, ground and sea, plants and street things, sky and weather |
| `public/src/surfaces.js`, `render.js`, `effects.js` | materials and light, the picture, smoke, rain, light beams |
| `public/src/physics.js`, `vehicles.js`, `carbody.js`, `bodies.js` | physics, vehicles, car shapes, sitting and falling |
| `public/src/player.js`, `people.js`, `citizens.js`, `traffic.js`, `police.js` | you, how people look, what people, cars and police do |
| `public/src/missions.js`, `ui.js`, `audio.js`, `main.js` | jobs, screens, sound, and what joins it all |
| `tools/` | Python scripts that made the models (only needed to make them again) |

Who made what, and under which licence: [CREDITS.md](CREDITS.md).
