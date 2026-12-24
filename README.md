<p align="center"><img src="docs/images/icon.png" width="88" alt="Navy Night icon: a crescent moon on navy"></p>
<h1 align="center">Navy Night</h1>
<p align="center">A Chrome extension that turns every website into a calm, VS Code style navy.<br>Made for long software development and study sessions, especially in the evening.</p>
<p align="center">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-3f77ac">
  <img alt="Vanilla JavaScript" src="https://img.shields.io/badge/JavaScript-vanilla-3f77ac">
  <img alt="No dependencies" src="https://img.shields.io/badge/dependencies-0-3f77ac">
  <img alt="No tracking" src="https://img.shields.io/badge/tracking-none-3f77ac">
</p>

![A Wikipedia article before and after: a white page becomes deep navy with soft grey text](docs/images/light-page.png)

**Contents:** [Problem](#the-problem) · [Solution](#the-solution) · [Features](#features) · [Install](#install) · [How it works](#how-it-works) · [Challenges](#challenges-and-what-fixed-them) · [Results](#results) · [Privacy](#privacy) · [Limits](#known-limits)

---

## The problem

This project started with my own routine: long software development and study sessions, often running late into the evening. Hours of switching between code, documentation and course pages left my eyes tired, and a white page felt too bright even with the monitor's brightness at zero.

The obvious answer, dark mode, did not fully solve it:

| What you look at | Colours | Contrast | How it feels |
|---|---|---|---|
| Ordinary website | black on `#ffffff` | 21 : 1 | The whole screen is a lamp |
| A typical dark mode | `#efefef` on `#191919` | 15.3 : 1 | The text itself glares |
| VS Code, One Dark style | `#abb2bf` on `#282c34` | 6.6 : 1 | Comfortable for hours |

My code editor was the one window that never felt tiring. It uses a deep navy instead of black and soft grey instead of white, and still clears the 4.5 : 1 contrast that WCAG AA asks of body text.

**So the goal was not "another dark mode". It was to make the whole browser feel like the editor**, and that includes sites that already have a dark mode.

## The solution

Navy Night reads the colours a page uses and moves each one to a matching place in a navy palette. White pages come down to navy, and black pages come *up* to the same navy.

![A dark chat page before and after: black background and white text become navy and soft grey](docs/images/dark-mode.png)

The project has two parts, because Chrome does not let one package do both jobs:

| Folder | What it colours |
|---|---|
| [`navy-night-extension`](navy-night-extension) | Websites and online PDFs |
| [`navy-chrome-theme`](navy-chrome-theme) | Chrome's own tabs, toolbar and new tab page |

## Features

<img align="right" width="290" src="docs/images/popup.png" alt="The popup, with site mode, four colours, brightness sliders and evening settings">

- **Four palettes:** VS Code navy, Midnight navy, Slate grey and Soft black.
- **Evening mode:** between two times you choose, it dims below the monitor's own minimum and warms the text. The navy stays navy.
- **Picture care:** mostly white images are dimmed, and black logos are lightened so they do not vanish.
- **PDF support:** PDFs opened in Chrome turn navy too.
- **Browser IDEs:** handles the terminal and minimap of VS Code based editors, which are drawn on a canvas.
- **Per-site control:** choose *Smart*, *Filter* or *Off* for each site.
- **No white flash:** pages are covered before their first paint.
- **Shortcuts:** `Alt+Shift+D` everywhere, `Alt+Shift+S` for this site.
- **Printing is untouched:** pages still print in their original colours.

<br clear="right">

### Palettes

![The same article in VS Code navy, Midnight navy, Slate grey and Soft black](docs/images/palettes.png)

### PDFs

![A PDF before and after: white paper becomes navy](docs/images/pdf.png)

## Install

Navy Night is not on the Chrome Web Store, so it is loaded from a folder. It needs Chrome 120 or newer.

1. Download this repository (**Code → Download ZIP**) and unzip it somewhere permanent. Chrome runs the extension from that folder.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose `navy-night-extension`.
4. Optional: click **Load unpacked** again and choose `navy-chrome-theme`.
5. Optional, for PDFs saved on your computer: open Navy Night's **Details** and turn on **Allow access to file URLs**.

## How it works

```mermaid
flowchart LR
  A[Page stylesheets] --> B[Read every colour]
  B --> C{What is it for?}
  C -->|background| D[Navy range]
  C -->|text| E[Soft grey range]
  C -->|border| F[Subtle lines]
  C -->|shadow| G[Stays dark]
  D & E & F & G --> H[Override sheet]
  H --> I[Navy page]
```

**1. Colour by purpose.** The same white means "page" as a background and "glare" as text, so each role has its own curve. The maths runs in OKLab, a colour space where equal steps look equally bright. Hues survive, so a red warning is still red.

**2. Override, do not edit.** For each stylesheet the engine builds a second one that holds only the remapped colours, and attaches it through `adoptedStyleSheets`. No extra elements are added to the page.

**3. A fallback for pages without CSS colours.** Google Docs and PDFs draw their text as pixels. *Filter* mode covers those with one `backdrop-filter` layer that flips the lightness and tints the result.

### Technology

| Area | Used |
|---|---|
| Platform | Chrome Extensions, Manifest V3 |
| Language | Plain JavaScript, HTML and CSS, with no build step and no libraries |
| Styling engine | CSSOM, constructable stylesheets, CSS custom properties |
| Colour | OKLab colour space |
| Page tracking | `MutationObserver`, open and closed Shadow DOM |
| Testing | Headless Chrome driven over the DevTools Protocol from Node.js |

<details>
<summary><b>Project structure</b></summary>

```text
navy-night-extension/
  manifest.json
  background.js        shortcuts, badge, cross-origin stylesheet requests
  shared/config.js     palettes, default settings, evening schedule
  content/color.js     colour parsing and the OKLab curves
  content/css.js       turns a stylesheet into its navy override
  content/main.js      keeps the overrides in step with the live page
  popup/               the settings popup
navy-chrome-theme/
  manifest.json        colours for Chrome's own interface
```

</details>

## Challenges and what fixed them

| Challenge | Fix |
|---|---|
| Design systems store colours as bare numbers, such as `--bg: 60 2% 18%` | Every variable gets separate background, text, border and shadow versions |
| Chrome reports an empty value for `border: 1px solid var(--c)` once one side is overridden | The original value is recovered from the stylesheet's source text |
| Stylesheets on another domain cannot be read by the page | The background worker fetches them, with retries in case it is asleep |
| Warming the screen turned the navy into plain grey | Warmth now applies to text and images only |
| An SVG filter had no effect on Chrome's PDF viewer | Replaced with a `backdrop-filter`, which does reach it |
| Large sites were converted again and again while loading | Only the rules that changed are converted. GitHub's first paint went from 3.6 s to 1.2 s |

## Results

- An automated check looked for bright backgrounds, harsh text and unreadable text on Wikipedia, GitHub, MDN, YouTube, Google, W3Schools, SAP Learning, the SAP CAP docs and shadcn/ui. After the fixes above, the pages came up navy with readable text.
- A frame-by-frame check of 18 fresh page loads found no white frame.
- The default text contrast is 6.6 : 1, down from 15 to 21 : 1, and still above the WCAG AA level.

These are colour and rendering checks. Navy Night is a comfort tool, and no medical claim is made.

## Privacy

- No analytics, no accounts and no data collection.
- Settings are stored only in your browser.
- The extension asks for access to all sites because it has to recolour all sites. Its only network requests re-fetch stylesheets and images that the open page already uses, and they are sent without cookies.

## Known limits

- Chrome does not allow extensions on its own settings pages, on the Web Store, or inside another extension's side panel.
- Very large sites take longer to finish loading, because all their styles are converted.
- In PDFs, the area around the paper turns mid-grey. *Fit to width* hides most of it.
- Google Docs uses *Filter* mode by default, but has not been tested with a signed-in account.

---

<sub>Screenshots show the Wikipedia article <a href="https://en.wikipedia.org/wiki/Night_sky">Night sky</a>, text available under <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>. Navy Night is not affiliated with Wikipedia, Microsoft or Google.</sub>

<p align="center">Made by <a href="https://github.com/ashardeveloper">ashardeveloper</a></p>
