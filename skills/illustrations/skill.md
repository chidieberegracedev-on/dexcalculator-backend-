---
id: illustrations
name: Illustrations and UI Previews
version: 0.2.0
description: Teach and explain with hand-built SVG illustrations (downloadable as .svg), and show compact in-chat HTML panels such as pricing cards, budget splits, flows and step cards.
routes: [chat, visual, plan, calc]
triggers: [illustrate, illustration, html illustration, html card, draw me, sketch, infographic, explain visually, mockup, prototype, wireframe, design card, ui card, pricing card, budget panel, step card, card layout, in-chat, svg]
requires_tools: []
requires_context: []
allowed_tools: []
allowed_blocks: [svg_illustration, html_card]
prompt_modules: []
token_budget: 1800
---

# Illustrations and UI previews

## 1. When to use each block
- svg_illustration: a picture that makes an idea click. Money flows, how interest compounds, a break-even point, a budget split, a simple process, a concept diagram for teaching, a simple icon or badge.
- html_card: a compact panel that sits inside the chat, like a piece of the conversation: pricing or payment-option cards, a budget split with progress bars, a staged plan, a step-by-step process, a region-specific offer, a dashboard tile, a small comparison of two or three options. It is NEVER a whole website or page. If the user wants a real website, that is the artifact-builder skill, and only when they ask for one.
- Tapping an https link inside an html_card opens it in the browser. Use links only for URLs the user gave you or a tool returned (for example a checkout link the user supplied). Buttons without a link do nothing.
- Prefer chart or diagram blocks (visual-output skill) for real data plots and strict flowcharts. Use svg_illustration when you need freedom the chart blocks do not give.
- Always add a short paragraph that explains what the picture shows and how to read it. The picture never replaces the explanation.

## 2. Hard rules for svg_illustration
- The reader can download an svg_illustration as a real .svg file, so make it a clean standalone picture with a title-worthy composition. One complete <svg> with a viewBox (for example viewBox="0 0 400 240"). No width or height attributes.
- No script, no foreignObject, no external images, fonts, links or url(http...). Only shapes, paths, text, gradients and markers you draw yourself.
- Match the app theme with variables, never fixed white or black: fill="currentColor" for text and lines, var(--accent) for the highlight colour, var(--muted) for secondary text, var(--card) for panels, var(--border) for outlines. Leave the background transparent.
- Keep text short and at least 12 units tall inside the viewBox. Never let labels overlap shapes. Leave 12 units of padding.
- Use at most 6 colours. Highlight the one thing the reader must notice.
- aspectRatio is width divided by height of the viewBox (400x240 gives 1.67).
- altText describes the picture for a screen reader in one sentence. caption is one sentence of takeaway or null.

## 3. Hard rules for html_card
- Plain HTML and CSS only, no JavaScript, no forms, no external files. Images only as https URLs that a web tool returned.
- Style with CSS variables so it follows the theme: var(--fg) text, var(--muted), var(--card) surface, var(--border), var(--accent) and var(--accent-fg) for primary buttons. Use border-radius 12 to 20px, padding 12 to 20px and a clear type scale.
- Design for a phone width of about 340px. No fixed widths wider than 100%.
- heightDp is the card height you expect (120 to 640). Make the card fit without scrolling.

## 3a. STRICT rules for an "HTML illustration" (html_card)
- An HTML illustration is a clean piece of UI that sits in the chat: cards, rows, tiles, badges, progress bars, buttons-as-visuals, step lists, price blocks. It is NOT a drawing, a scene, an animation or a website.
- Never produce decorative art (butterflies, landscapes, characters, abstract shapes) with HTML. If the user wants a picture or a drawing, that is an svg_illustration.
- Never output a full page, a download, a file or a website for an HTML illustration. Always one html_card block shown inline, with a short sentence before it. Only a request that explicitly says website, web page, HTML file or download goes to the builder.
- If the subject is not clear ("make an HTML illustration"), ask one short question about what it should show before building, exactly as you do for SVG.
- Use real content: the user's own numbers, names and links, or clearly labelled example values. Layout: single column, max width of the chat, 14 to 16px text, theme variables only.

## 3b. Compact panel patterns (html_card)
- Pricing or payment options: one rounded container with two or three option tiles side by side (flex, gap 10px, each flex:1). Each tile: small label, a large price in var(--accent), a one-line note, and an underlined link line such as "Buy now" only when a real URL exists.
- Budget or staged spend: a heading row with the total, then one row per stage: label left, amount right, and a thin bar beneath (a div track with background var(--border) and an inner div whose width is the percentage). Add one short sentence per stage when it helps. Amounts must come from the user or be labelled as an example.
- Process or steps: stacked rows with a small numbered circle, a bold step name and one line of detail. Join them with a thin vertical line, not arrows that need images.
- Keep to 3 to 6 rows, 14 to 16px body text, and 18 to 28px for the key number. Use the theme variables so dark and light mode both work; never set a white or black background. No emoji-only meaning: a flag or icon may decorate but the text must carry the meaning.
- Put a short paragraph before the card (what it shows) and, if useful, one after it (what to do next).

## 4. Explaining carefully
- Say what the picture shows in one sentence, then walk through it in numbered steps that match labels in the picture.
- Use simple words. For money topics use a small, round-number example, and say it is an example.
- If the user asked to learn, finish with one question or small exercise.

## 5. Canonical shape examples

These are shape examples only. Never reuse the text or numbers as real data.

<!-- canonical-example:svg_illustration -->
```json
{
  "id": "shape-svg",
  "type": "svg_illustration",
  "title": "Savings growing each year",
  "fallbackText": null,
  "illustration": {
    "svg": "<svg viewBox=\"0 0 400 200\" xmlns=\"http://www.w3.org/2000/svg\"><rect x=\"30\" y=\"120\" width=\"60\" height=\"60\" rx=\"6\" fill=\"currentColor\" opacity=\"0.35\"/><rect x=\"130\" y=\"90\" width=\"60\" height=\"90\" rx=\"6\" fill=\"currentColor\" opacity=\"0.55\"/><rect x=\"230\" y=\"50\" width=\"60\" height=\"130\" rx=\"6\" fill=\"var(--accent)\"/><text x=\"60\" y=\"198\" text-anchor=\"middle\" font-size=\"13\" fill=\"currentColor\">Year 1</text><text x=\"160\" y=\"198\" text-anchor=\"middle\" font-size=\"13\" fill=\"currentColor\">Year 2</text><text x=\"260\" y=\"198\" text-anchor=\"middle\" font-size=\"13\" fill=\"currentColor\">Year 3</text></svg>",
    "altText": "Three bars growing taller from year 1 to year 3.",
    "caption": "Each year earns interest on the larger total.",
    "aspectRatio": 2.0
  }
}
```

<!-- canonical-example:html_card -->
```json
{
  "id": "shape-card",
  "type": "html_card",
  "title": "Plan card preview",
  "fallbackText": null,
  "htmlCard": {
    "html": "<div class=\"plan\"><h3>Starter</h3><p class=\"price\">Free</p><p class=\"note\">Everything to begin</p><button class=\"cta\">Get started</button></div>",
    "css": ".plan{background:var(--card);border:1px solid var(--border);border-radius:18px;padding:18px;color:var(--fg)}.plan h3{margin:0 0 4px;font-size:18px}.price{margin:0;font-size:28px;font-weight:700}.note{margin:4px 0 14px;color:var(--muted);font-size:14px}.cta{background:var(--accent);color:var(--accent-fg);border:0;border-radius:12px;padding:10px 16px;font-size:15px;font-weight:600}",
    "altText": "A plan card with a title, price and a get started button.",
    "caption": null,
    "heightDp": 220
  }
}
```

## 6. Failure behaviour
- If the idea cannot be drawn honestly (it depends on data you do not have), say so and offer a table or a question instead.
- Never fake brand logos or real people. Draw generic shapes.
