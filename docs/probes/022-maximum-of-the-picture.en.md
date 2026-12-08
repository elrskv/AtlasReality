# Probe 022 — the maximum of the picture on the web

- **Date:** 9 December 2026
- **Status:** closed. The author looked (§72) and barely saw a difference; "let's move on already" (§73)
- **Question:** what else does the web give when the task is not to bring the picture up to the bar but to squeeze everything out of it? What does each step cost?
- **Russian version:** [`022-maximum-of-the-picture.ru.md`](022-maximum-of-the-picture.ru.md)

The author's words on probe 021: "the quality itself reaches the bar. I'd like to test the maximum of what we are capable of" (discussion 2, §69); asked whether to start — "Yes, start" (§70). The assistant picked the techniques (under §41); the author judges by eye.

## The answer in short

- **A third tier, "Maximum", was added to the scene of probe 021.**
  - The star's light goes through the dust of the nebula, so the cloud shadows itself.
  - The gas scatters light forward, so edges seen against the star brighten.
  - The model is lit by the real nebula, not by similar colours.
  - The star casts shadows on the model.
  - Anti-aliasing is temporal (TRAA).
  - The nebula volume is denser and there are more stars.
  - Lens effects were added.
- **Cost on an RTX 3080 at 1920×1080: "Maximum" costs 10.2 ms per frame, the full tier 6.3 ms.** The budget for 60 frames per second is 16.7 ms, so there is still a margin.
- **In 4K "Maximum" costs 33.9 ms, which is 30 frames per second.**
  - The full tier is now expensive in 4K too: 21 ms. Before the nebula was animated it was 8.7 ms.
  - The expensive part is the nebula, marched through every pixel of the screen.
  - The next lever is to march it at half resolution (see "What next").
- **What the eye sees (the assistant's view):**
  - The nebula has more depth: shadows and dark hollows near the star, and the edge of the cloud glows against the star.
  - The model takes on the colour of the nebula's light.
  - Beams of light in haze did not work out: the haze fogs the sky, so it is switched off.
- **What the web still does not give:** ray tracing and real bounced light between objects. Clouds also cast no shadows on the model: the nebula lights the model but does not shade it.

![Overview: left the full tier (probe 021), right "Maximum"](img/022-1-overview.jpg)

## How to look at it

- **On the PC:** run the `graphics` configuration in `.claude/launch.json` and open `http://localhost:5084/?tier=max`, or press the "Максимум" button in the panel.
- **From the phone:** `http://192.168.0.3:5084/?tier=max`. The firewall rule for port 5084 is already in place, but "Maximum" is meant for a PC graphics card, so there is little point in trying it on the phone.
- **Switching single techniques:** `?tier=max&off=light,env,shadows,traa,lens` turns techniques off. The haze is the other way round: `?tier=max&haze` turns it on.

## What was built

The code is one-off, in `prototype/graphics/`, on top of probe 021. The full and simple tiers are unchanged.

| Technique | How | File |
|---|---|---|
| Light through the dust | A compute shader builds a 128³ light volume. From every point a ray goes to the star in 64 steps and adds up the gas and dust on the way. Every step of the view ray reads how much light arrived. The light volume is carried by the same flow as the gas. It is computed once: 6 ms on the GPU | `nebula.ts` |
| Forward scattering | Henyey-Greenstein phase function with two lobes: the gas is brighter when seen against the star. The gas's own glow also depends on whether light reaches it, so it is darker in the shadows | `nebula.ts` |
| Dust reflects | Dust not only absorbs but also scatters the star's light in a bluish colour, like a reflection nebula | `nebula.ts` |
| The nebula lights the model | A cube map around the model is redrawn every 12 frames: a ray goes through the same nebula with the same flow. three prefilters it for rough materials (PMREM) | `compass.ts` |
| Shadows | The star's point light casts shadows (a 1024² cube shadow map); the model shades itself | `main.ts` |
| Temporal anti-aliasing | TRAA instead of MSAA 4×. The step noise of the nebula ray changes every frame and the history averages it away. The empty sky has no velocity to reproject by, so a black sphere stands behind everything | `main.ts` |
| Lens | Ghosts of bright spots, lens dirt (a texture drawn in code, nothing downloaded), film grain. Colour fringes (chromatic aberration) are wired in but off: they doubled the stars | `main.ts`, `lens.ts` |
| Denser | A 256³ nebula volume (was 192³), 96 ray steps (was 72), 600 thousand stars (was 400) | `tier.ts` |
| Haze with beams | A thin haze over the whole volume that glows only where the light reaches. It was meant to show beams; it came out as fog around the star with no beams visible. **Off**; `?haze` turns it on | `nebula.ts` |

![From behind the cloud towards the star: the cloud's edge glows, shadows below. Left full, right "Maximum"](img/022-2-behind.jpg)

![From the side: the gas in front of the star is lit by it; shadows in the cloud](img/022-3-side.jpg)

![The compass: on the right it is lit by the nebula — red light from below, shadows from the star](img/022-4-compass.jpg)

## Measurements

The author's PC: RTX 3080, the Claude app's built-in browser (Chromium), 9 December 2026.

- "Frame cost" is 300 frames back to back, each waiting for the GPU.
- Runs differ by about ±0.5 ms.

| What | 1920×1080, mean | 95% of frames faster than |
|---|---|---|
| Full tier (probe 021, with the animated nebula) | 6.3 ms | 7.8 ms |
| **"Maximum"** | **10.2 ms** | **12.2 ms** |
| "Maximum" without light through the dust | 9.0 ms | 11.2 ms |
| "Maximum" without the nebula lighting the model | 10.2 ms | 12.4 ms |
| "Maximum" without shadows | 9.6 ms | 11.7 ms |
| "Maximum" with MSAA 4× instead of TRAA | 10.9 ms | 12.5 ms |
| "Maximum" without the lens | 10.8 ms | 12.9 ms |
| "Maximum" with the haze | 12.5 ms | 15.1 ms |

| What | 3840×2160, mean | 95% of frames faster than |
|---|---|---|
| Full tier | 21.0 ms | 26.5 ms |
| "Maximum" | 33.9 ms | 38.9 ms |

What follows:

- **Light through the dust costs 1.3 ms; shadows cost 0.6 ms.**
- **The nebula's light on the model and the lens cost almost nothing,** within the run-to-run spread. The model's light is redrawn every 12 frames.
- **TRAA is cheaper than MSAA 4×,** by 0.7 ms.
- **About 2.5 ms between the full tier and "Maximum" is density:** a bigger volume, more steps, more stars.
- **In 4K the frame is expensive in both tiers.**
  - The nebula ray goes through every pixel, and 4K has four times as many pixels.
  - The fine noise at the edges of the gas from §69 is expensive in 4K: the full tier went from 8.7 to 21 ms.
  - For a 4K monitor the nebula has to be marched at half resolution.

## What did not work and what was not checked

- **Beams of light in haze.** For beams to show, dense clumps with gaps have to stand between the star and the eye, and the haze must not glow on its own. In this scene the star sits in an empty bubble and the cloud is far off, so the haze gave an even glow. Beams are a matter of staging the scene, not of the platform.
- **Shadows of the clouds on the model.** The model takes the nebula's light, but the light volume does not reach it. It can be done: one sample of the light volume in the model's shader.
- **Bounced light between objects (SSGI).** three has screen-space global illumination. The sky has almost nothing to bounce off: one model, and the nebula is drawn after the scene, so it is not part of that pass. Not switched on.
- **HDR output to the monitor.** three can give the canvas an extended range, but there is no way to check it here: the shots are 8-bit, and whether the author has an HDR monitor is unknown.
- **The stars are softer in "Maximum":** TRAA slightly blurs points smaller than a pixel. It shows on large shots.
- **The first frame of "Maximum"** took 14 s to arrive in a background tab, the time it takes to build the shaders. The full tier takes 1–3 s. This was not measured in an open window. If the delay stays, the shaders should be built in advance.
- **Taste.** The assistant chose the brightness, the strength of the effects and the colours from screenshots; the author has not looked yet.
- **The phone** was not tried, as in probe 021.

## What the author said

Discussion 2, §72: "what was I supposed to see in the changes? a bit of glow animation was added, the sun shines, I see the star animations". The author barely saw a difference from the full tier. The assistant's reading: the new rendering techniques give little on this scene, and the ceiling of the picture is now set by how the scene is staged, not by the platform.

## What next

1. **The author looks at "Maximum"** and decides what of it the sky needs: all of it, some of it or none.
2. **The nebula at half resolution, carefully upscaled to full.** This is the main lever for the cost, for 4K and for the phone.
3. If the author wants beams: stage the scene for them (dust clumps near the star, a view through them) and try again.

## What goes into a spec

When the spec of the sky comes, it gets:

- quality tiers with switches for single techniques;
- the light volume for the nebula;
- the nebula's light on models through a cube map;
- temporal anti-aliasing with a black sky sphere for reprojection.
