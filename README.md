# City Pulse: Paris

Live Paris data plays a generative psytrance set and drives a psychedelic 3D city.

Run `npm start`, then open http://localhost:5180. Keys: M mutate look, B previous look, N next section, T new melody, R today's ride, G free ride (the game: catch gold pads on the beat, avoid red), P pause, C calm, H hide text, Space pause.

- `server.mjs`: serves the page on this computer, plus the metro and plane feeds (`public/live.js` fetches the rest in the browser)
- `public/dsp.js`: composer and synthesiser (kick, layered bass, ladder-filter acid, lead, pads, drums, effects)
- `public/worklet.js`: runs the synth on the browser's audio thread
- `scripts/render.mjs`: renders a full track offline and measures the mix (`node scripts/render.mjs out.wav`)
- `public/city.js`: buildings, streets, Seine, gates, creature, Eiffel Tower, bikes, planes, rain, sky
- `public/main.js`: camera, effects, controls, and the link between data, sound and picture
- `scripts/bake.mjs`: rebuilds the map files from OpenStreetMap (`npm run bake`)

| Data | Controls | Freshness |
|---|---|---|
| Planes (adsb.lol) | acid riff and its filter; a second plane adds a squelch | about 30 s, slower once half the daily limit is used |
| Vélib' | which notes of a written arpeggio sound; light columns | 1 min, played over the following minute |
| Road sensors (Ville de Paris) | energy, tempo, street flow | same hour last week; published days late |
| Metro (Île-de-France Mobilités) | hand percussion; trains drawn under the city | about 100 s, positions estimated between stations from expected times |
| Weather (Open-Meteo) | key, pads, wind, rain | 10 min |
| Air quality (Open-Meteo) | acid resonance | 30 min |

## Metro token

Put your PRIM token in `.env` as `PRIM_TOKEN=...`. Only `metro.mjs` on the server reads it; it is git-ignored and never sent to the page. Without it everything else still works. `METRO_SIM=1 npm start` runs pretend trains. `node scripts/bake-metro.mjs` rebuilds the metro map.

Before publishing: check each feed's licence and limits, lighten it for phones, and set `HOST=0.0.0.0` on the host.

The sound design was informed by the notes in https://github.com/Lulzx/psy and https://github.com/moai-heads/psybeat. Neither has a licence, so no code was copied.

## Today's ride and the result card

Everyone gets the same line, melody, key and tempo each day; it changes at midnight in Paris (`today()` in `public/card.js`). After a run, `public/card.js` draws a picture to share: Paris lit as much as the player lit it. Links ending in `#daily` open straight into today's ride. If the site moves, change `SITE` in `public/card.js` and the addresses at the top of `public/index.html`.

## Metro rides

Each run of the game follows the next real metro line, all of 1 to 14, then the same lines the other way. The order is `RIDES` in `public/game.js`. Winding lines are smoothed more, so the road can pass a few hundred metres from some stations. 3bis and 7bis are too short for a run.

## Put it online for free (GitHub Pages)

1. Create a **public** repository on GitHub, for example `city-pulse`, and push this folder to its `main` branch. `.env` is ignored, so the metro token is not uploaded.
2. Settings > Secrets and variables > Actions > New repository secret: name `PRIM_TOKEN`, value: the token from `.env`.
3. Settings > Pages > Source: **GitHub Actions**.
4. Actions tab: run **Live data** once, then **Publish site** once.

The site is then at `https://<your name>.github.io/<repository>/`. Pushing to `main` publishes again. **Live data** refreshes the metro and planes about every 10 minutes; GitHub may run it late, and pauses it after 60 days without activity in the repository (switch it back on in the Actions tab).

Weather, air, traffic and bikes are fetched by each visitor's browser (`public/live.js`). The Open-Meteo weather service is free for non-commercial use only.
