# GP-13.4 — Structural comparison

Canonical models (Heart and strategic-cube modelSeed 1). Static values calculated from repository geometry; CI report regenerates metrics. No behavior or difficulty claims.

| Metric | Heart | Strategic cube |
|---|---:|---:|
| voxels | 951 | 343 |
| colors | 4 | 8 |
| dominant | 0.4143 | 0.1895 |
| entropy | 0.8537 | 0.9662 |
| surface | 396 | 218 |
| hidden | 0 | 2 |
| regions | 7 | 51 |
| fragmentation | 0.0032 | 0.1284 |
| mixed | 0.2577 | 0.5465 |
| asymmetry | 0.1349 | 0.6861 |
| depth | [396,294,194,67] | [218,98,26,1] |
| meanDepth | 0.9285 | 0.4461 |
| crossDepthContacts | 442 | 151 |
| crossDepthShare | 0.4210 | 0.7190 |
| buried | 0.5836 | 0.3644 |
| sci | 26.4311 | 63.7176 |

Depth is shortest occupied-cell path to any initially exposed voxel (surface depth 0), including internal cavity surfaces. Contacts directed from shallower to deeper adjacent cells of different colors are potential exposure routes, not mandatory prerequisites. Reflection mismatch includes absent reflected cells; fragment index is excess connected components divided by voxels minus used colors. Structural SCI v1 uses 25% color pressure (clamped (colors-5)/3), 20% cross-depth share, 15% fragmentation, 15% asymmetry, 20% buried share and 5% normalized entropy. This proxy replaces unmeasured behavioral terms; not calibrated, not comparable to final SCI. Higher score does not establish harder gameplay. No gameplay changes.
