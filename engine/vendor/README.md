# Vendored libraries

`three.js` is three.js r188 (MIT, licence at the top of the file) bundled with its `UnrealBloomPass` and `FullScreenQuad` add-ons into one classic script that defines `window.THREE`. Recent versions of three.js only ship as JavaScript modules, which browsers refuse to load from a page opened straight from disk. Bundling keeps the pages working with a double click, and without the Internet.
