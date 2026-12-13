/* global module */
// From docs/: npx --yes tailwindcss@3.4.17 -i tailwind.input.css -o assets/tailwind.css --minify
module.exports = {
  content: { relative: true, files: ['./index.html'] },
  theme: { extend: { fontFamily: {
    sans: ['Inter', 'sans-serif'],
    display: ['Space Grotesk', 'sans-serif'],
    mono: ['JetBrains Mono', 'monospace'],
  } } },
};
