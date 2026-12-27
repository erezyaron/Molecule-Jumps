# Molecule skydives

A site for coming up with skydiving formations. Every formation is a molecule: atoms are flyers, bonds are grips.

Benzene is a 6-way star. Cyclobutane with everyone in a pinwheel is a donut. Caffeine is a 14-way.

## What it does

- **Jump ideas** for 2 to 24 people, 1 to 12 points, in six orientations: belly, back, head-up, head-down, belly + back, up + down. Choose how hard the transitions should be and which kinds of molecule to use.
- **234 shapes** from 162 real molecules, with geometry computed by RDKit. Many come as a skeleton and with hydrogens.
- **Levels**: hard head-up and head-down jumps dock people on feet, or fly a closed ring above the others. Prismanes and cubane are two stacked rings.
- **Editing**: drag flyers, turn them, drag a hand onto someone to take a grip, add or remove people, change facing, undo and redo.
- **Playback** in 2D or 3D. Between points everyone gets the slot that keeps total movement lowest.
- **Three looks**: Sky, Dive card (black and white, for printing) and Model kit (ball and stick).
- **Dive sheet** as a PNG, and a jump code that opens the jump on another device.

## Run it

No build step and nothing to install.

```bash
npm start
```

Then open http://localhost:5173. Saved jumps stay in that browser. On claude.ai the same page saves to its own private database.

```bash
npm test
```

## Publish

Set the repository's Pages source to **GitHub Actions** in Settings > Pages.
The Pages workflow tests and deploys the site on every push to `main`, including
merges, and can also be run manually from the Actions tab.

## How a molecule becomes a formation

1. `tools/build_molecules.py` writes `data/molecules.js`. To add a molecule, add a `Name|SMILES|kind` line (plus `|other names` if useful) and rerun it.
2. `src/solver.js` finds the shape's symmetry, searches everyone's heading while keeping that symmetry, then gives out grips. People are held by the hand, elbow or leg, and vertical flyers also by the foot, never by the rig. Whoever holds a vertical flyer's leg or foot flies at that height. Each of those is used once. Finally it nudges bodies until grips are in reach and nobody overlaps.
3. `src/plan.js` rotates, mirrors and re-slots each point to suit the one before it, and rates the transition.
4. `src/render2d.js` and `src/render3d.js` draw the result. Body sizes and joints are in `src/body.js`.

## Limits

This is a sketching tool. Reach, difficulty and freefall time are estimates from simple body geometry, not flight physics. Heights only change where someone holds a vertical flyer's leg or foot. Check any jump with your organiser before you fly it.

three.js is included in `vendor/` under its MIT licence.
