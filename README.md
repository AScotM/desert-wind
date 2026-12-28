# desert-wind

A quiet, original procedural desert landscape. Layered dunes, warm atmospheric
light, fine sand grain and gently moving wind particles. A small visual artwork
rather than a system-monitoring dashboard.

Version 1.0.0 — GPL-3.0-or-later.

## Run

Open `index.html` in a modern browser. No installation, build step, backend,
framework, CDN, image files, account or API is required.

For a local HTTP server:

```bash
python3 -m http.server 8080
```

Open `http://localhost:8080/` in a browser.

### Apache deployment

Copy the directory contents into a directory served by Apache, for example
`/var/www/html/desert-wind/`. Ensure the files are readable by the web server
and have the appropriate SELinux web-content labels on an enforcing Fedora
system. No PHP, CGI or server-side processing is needed.

## Controls

- **Wind:** change the movement and visibility of the drifting sand.
- **Light:** choose Dawn, Gold or Twilight. Gold is the default.
- **Pause / Play:** stop or resume the motion.
- **Fullscreen:** enter or leave fullscreen when supported by the browser.
- **Hide controls:** reveal the landscape without the title or panel.
- **Show controls:** restore the interface.

Keyboard shortcuts when a control is not focused: Space to pause/play,
H to hide/show the interface, F for fullscreen. Escape leaves native
fullscreen.

The scene starts paused when the browser requests reduced motion. You can
resume the animation manually.

## Implementation

- HTML5 and responsive CSS.
- Vanilla JavaScript and Canvas 2D.
- Curved ridgelines, overlapping dune layers, atmospheric gradients and
  deterministic procedural grain.
- Seeded drifting particles and subtle continuous camera movement.
- Cached static terrain and a roughly 30 FPS animation cap.
- Resolution scaling and a canvas pixel budget to reduce unnecessary
  rendering overhead.
- Animation stops in hidden tabs, when paused, and in calm air (after any
  lighting transition).

The landscape is a stylized artistic interpretation, not a physical wind
simulation. All visuals are generated locally in the browser; it is silent,
makes no external requests and does not store user data.

## Source files

- `index.html` — page structure and accessible controls.
- `style.css` — layout, responsive interface and theme.
- `app.js` — drawing, procedural terrain, animation and event handlers.
- `test_app.js` — dependency-free numerical tests for Node.js.

## Tests

With Node.js 18+ installed (only needed for optional tests):

```bash
node --test test_app.js
```

The tests cover deterministic random generation, spline geometry,
portrait framing, particle counts, wind motion, particle wrapping,
resolution bounds and palette consistency.

The release was also exercised in headless Chromium at 1440×900,
390×844 and 320×680. Browser checks covered rendering, animation, light
selection, changing wind, pausing, hiding/restoring controls, fullscreen
where supported, reduced motion and absence of external network requests.
Firefox and other browsers were not separately tested.

## License

GNU General Public License, version 3 or later. See [LICENSE](LICENSE).
