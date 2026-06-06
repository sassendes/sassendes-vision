# Sassendes Vision

A desktop app that turns your webcam into a hand-, face- and body-tracking playground. Move a 3D cube with your fingers, control your system volume by spreading your hands, or just watch a glowing skeleton map itself onto you in real time. Everything runs locally — no frames ever leave your machine.

Built with Electron, MediaPipe and Three.js.

## Modes

- **Skeleton** — full-body pose, face mesh (eyes, lips, brows) and both hands, drawn live over the webcam.
- **Cube** — split view: webcam on the left, a cube floating in space on the right. Move your hand to spin it, pinch to grab and drag it.
- **Volume** — spread your two index fingers apart to turn the actual Windows volume up and down, with reactive bars to match.

## Run it

```bash
npm install
npm start
```

The hand, face and pose models (and the MediaPipe runtime) are bundled in `src/`, so it works fully offline.

## Build an installer

```bash
npm run build
```

Outputs a Windows installer to `dist/`.

## License

MIT — see [LICENSE](LICENSE). Open source: [github.com/sassendes](https://github.com/sassendes)
