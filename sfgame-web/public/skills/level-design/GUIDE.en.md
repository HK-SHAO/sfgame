# Create a Shaofeng level

[中文指南](SKILL.md) · [JSON schema](../../level.schema.json)

In the standalone game, choose **Create** on the home screen, then **Copy level**. Edit the JSON in a separate editor, copy it and choose **Paste level** or press Ctrl/⌘ + V. Developer mode lets you test with extra sources and speeds. Scores are disabled there. The editor is unavailable inside Bilibili Toy.

## Try a hillside

```json
{
  "id": "hillside",
  "name": "Hill",
  "tagline": "Warm air rises",
  "theme": "dawn",
  "hint": "Try adding heat near the slope.",
  "world": { "w": 76, "h": 56, "cell": 1 },
  "terrain": { "sdf": "46 - 8*ss((x-36)/14) - y" },
  "budget": { "hot": 2, "cold": 0 },
  "spawn": { "x": -5, "y": 23, "vx": 23 },
  "goals": [{ "x": 61, "r": 8.5 }],
  "ambient": { "x": 1.5, "y": 0 },
  "par": 35,
  "feathers": [{ "x": 41.5, "y": 26.5 }, { "x": 52, "y": 29.5 }],
  "win": { "title": "Hill", "text": "A little warmth goes a long way." }
}
```

Increase the 8 in the terrain expression to raise the hill. Increase 14 to spread the climb over a wider area. Change one value per flight so you can tell what moved the plane.

## Design rules

- Give the level a unique lowercase ID of up to 32 letters, digits and hyphens. Check required properties and spelling against the schema. The game rejects unknown top-level fields.
- The origin is at the upper left. Positive y points down. A cell size of 1 works well. The padded grid must fit within 256 by 160 cells.
- Positive terrain values mean air. Zero is the surface. Negative values mean solid ground. A flat floor is `44-y`. Try `min(44-y,circle(38,26,6))` to add a floating island. Use finite values throughout the grid, including the margins.
- The plane starts at the ground unless you specify a height. A flag without y is anchored at the surface. Reach every goal in any order. A goal's detection circle sits two units above the anchor.
- Add fixed sources, fans, balloons or rings one mechanic at a time. Directions are in radians. Rings set the exit velocity. Balloons bounce the plane away. With `balloonGate` enabled you must pop every balloon to reveal the goals.
- Give the player a feasible route to each star. The timer adds four seconds per source still on the field and one extra second per second spent near the ground. Players can earn stars on separate flights.
- Return to the home screen and try the layout outside developer mode to verify the real budget. Avoid precision-only solutions and levels that finish without intervention.

## Share and contribute

A link stores the custom JSON and layout in its query string. Leave out private information. The encoded level must fit in 16,000 characters and some hosts impose shorter limits. Keep a copy of the original file.

For a built-in submission, follow the repository contribution guide. The level workshop runs from the web package after the WASM build.

```sh
pnpm levels map levels/luo-yu.json
pnpm levels search levels/luo-yu.json --flights 80
pnpm levels check
```
