# Kintsugi

A blue-and-white porcelain vase, painted with swallows, that you can break three times.

**[Open it](https://sufisoullabs.github.io/kintsugi/)**

1. **Gold.** Tap the vase until it gives way. Time almost stops, and the pieces hang in the air while you walk around them. The swallows peel off the glaze and fly. Press and hold to turn time back: the pieces fly home and every crack fills with gold.
2. **Night.** Break it again and the gold bursts out of the seams, settling on the glass as a fine mist. This time the vase heals with seams of night: look closely and you can see the universe through them.
3. **The universe.** The third time, the pieces are thrown away. Each one becomes a star, the room opens into space, and the gold mist on the glass turns out to have been stars all along.

Then time turns back on its own, all the way, until it is an ordinary vase again.

Drag to look around. On a keyboard, Space taps and holds.

## How it is made

- **three.js** for the scene, with hand-written shaders for the night seams, the sky and the stars.
- **Rust compiled to WebAssembly** for the fracture: the vase is unrolled into a flat sheet, broken into Voronoi cells with ragged cracks, and each cell is wrapped back onto the vase as a shard with a painted outside, a glazed inside and broken edges. The source is in `rust/`; the built `wasm/fracture.wasm` is checked in.
- The painting, the swallows, the clouds and the bands are drawn in code (`js/paint.js`); no image files.

To rebuild the fracture engine:

```
cd rust
cargo build --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/fracture.wasm ../wasm/
```

To run it locally, serve the folder with any static server, for example `python3 -m http.server`, and open it in a browser with WebGL.
