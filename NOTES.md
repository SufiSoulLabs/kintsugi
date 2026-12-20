# Kintsugi: where it stands

Run it: `python3 -m http.server 8770 --bind 127.0.0.1 --directory /home/joe/kintsugi`, then open http://localhost:8770
Rebuild the Rust fracture engine: `cd rust && ~/.cargo/bin/cargo build --release --target wasm32-unknown-unknown && cp target/wasm32-unknown-unknown/release/fracture.wasm ../wasm/`

## Done
- Stage 1: blue-and-white vase (js/profile.js shape, js/paint.js painting). Each tap cracks it along the real fracture lines; the 4th tap shatters it (Rust/WASM Voronoi fracture, rust/src/lib.rs, js/fracture.js). Time slows to about 1/50; drag to orbit; hold (or Space) to rewind; cracks heal in glowing gold that cools.
- Stage 2: the 13 painted swallows peel off their shards and become 3D flocking birds (js/birds.js) that circle forever, outside slowed time. They leave faint ghosts on the glaze.

- Stage 3: second break bursts the gold out of the seams: a spray flies past the viewer and settles as a fine gold mist across the edges of the screen, which lift off again on rewind (js/splatter.js); heal seals every seam, old and new, in black that looks into a procedural universe (js/cosmos.js, injected into the glaze shader in main.js).

- Stage 4: third break throws the pieces out into space (no slow-down); each shard shrinks into a star as it gets far (sprites from js/universe.js), the room fades to a cosmos sky, and a Milky Way of 60,000 points with gold dust and a dark lane rises once the sky is dark. Swallows glow faintly blue in space. Every star is gold. The very fine gold mist from the second break stays on the glass through the heal; it is spread evenly at the gold stars' density (splatter.js STAR_DENSITY) with only its brightness gathered at the screen edges, so on the third break each speck simply becomes a star where it was, and the rest of the sky is filled at the same density (no square edge). Shard stars and the Milky Way are gold too.
- Stage 5 (ending): 10 s after the universe forms (or on hold), time turns back by itself: stars fly home as shards, the sky fades, then on the whole vase the night seams turn back to gold while the gold mist leaves the screen, the gold fades to hairline cracks, the cracks seal, and the swallows fly home and settle back into the glaze. Then everything resets to the first vase.
- The user has minor suggestions to give now that the whole piece is done.
- Debug hook window.__kintsugi in main.js: remove before publishing.

## The story the user approved
3. (done) Second break: the gold seams melt into a glowing gold river winding through the frozen shards. On heal the seams are black, with stars and nebulae showing through them.
4. (done) Third break: the pieces are thrown away, each shard becomes a star, the gold river becomes the Milky Way, and the universe fills the scene. Swallows keep circling. Show this moment early: the user wants to see it to judge it.
5. (done) Ending: everything reverses back to the very first scene, as if time is running backwards (stars to shards, Milky Way to gold, cracks sealing, swallows returning to the glaze), until it is an ordinary porcelain vase again.
- Open question for the user: the swallows circle close and cross in front of the vase; they may want them farther back.
- Publish later as SufiSoulLabs/kintsugi on GitHub Pages, but only after the user approves. Never change the SufiSoulLabs site repo.
