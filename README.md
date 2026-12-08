# Micro Services

An app for Axis cameras (ACAP, AXIS OS 12 or later, aarch64) that puts a code editor on the camera.
You write JavaScript in the browser, press Run, and the script runs on the camera in a sandbox. It
talks to the device through binding packages:

| Package | What a script can do |
| --- | --- |
| `param` | read and write parameters |
| `log` | write to the output pane (`console.*` does the same) |
| `vapix` | call the camera's own HTTP API |
| `storage` | read and write text files on the SD card or network share |
| `overlay` | draw text, boxes and lines into the video |
| `datahub` | subscribe and publish on the Device Data Hub |
| `event` | declare, send and subscribe to events |
| `vdo` | save snapshots of the video, read its brightness |
| `kv` | keep small values between runs |
| `files` | read your own files, write under `data/` |
| `http` | call other hosts over HTTP and HTTPS |

A call that can fail returns the value and the error together and never throws:

```js
const [model, err] = param.get("root.Brand.ProdShortName");
if (err) {
  log.error(err.message);
} else {
  log.info("This camera is a " + model);
}
```

Scripts are ES modules, kept as files on the camera, and may import each other and the libraries that
ship with the app (`import { call } from "std/vapix"`; also `std/inputs`, `std/draw`, `std/scene`, `std/geometry`, `std/aoa`, `std/overlays`,
`std/test`, `std/xml`, `std/time`, `std/recordings`, `std/csv`, `std/encoding`). A script runs until it ends or Stop is pressed; one
started from the editor is also stopped about 15 s after the page is closed. Up to ten scripts can
run in the background instead: they keep running without the editor, are started again after a
failure, and start with the camera until you stop them. The editor ships examples for every package and library. A live view of
the camera sits beside the code, to see what a script draws or changes.

## Build and install

Needs Node, Docker, Git Bash (`bash` on the PATH) and, for work on a PC, Rust.

```powershell
.\build.ps1      # builds build\Micro_Services_<version>_aarch64.eap
.\deploy.ps1     # installs it on the camera of camera.env (ip, username, password)
```

Then open `https://<camera>/local/microservices/ui/` as an administrator. A build of your own is not signed: the camera
must allow unsigned apps (`deploy.ps1` switches that on). The releases carry a signed package as well.

## Working on it

- Editor with hot reload: in `ui/`, `npm run dev:camera` (scripts run on the camera) or `npm run dev`
  (scripts run in a host on this PC: `cargo run --release -p host -- --dev`).
- Run a script from the command line: `node scripts/camrun.mjs tests/param.js`.
- Check the page in a headless browser: `node scripts/uicheck.mjs https://<camera>/local/microservices/ui/`.

## Website

`website/` holds the project page (Astro, published to GitHub Pages by `.github/workflows/pages.yml`):
`cd website; npm install; npm run dev`. The docs themselves are in the app, beside the code.

Its Services page is the service library: ready-made scripts to download. A service is a folder in
`services/` with a `service.json` (name, description, the path of the script, the packages it uses, the
host it calls) and a `screenshot.jpg`. The page also offers `llms.txt` and a Claude skill, built from the
WIT files and the libraries, for writing a service with an AI assistant.

## More

`CLAUDE.md` describes the layout, the rules and how to add a binding package.

## Licence

MIT, see `LICENSE`. The licences of the bundled open source components are in `app/LICENSE`, which
ships inside the `.eap`.
