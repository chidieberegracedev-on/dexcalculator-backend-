---
id: illustrations
name: Illustrations and UI Previews
version: 0.1.0
description: Teach and explain with hand-built SVG illustrations, and show UI ideas as in-chat HTML/CSS design cards.
routes: [chat, visual, plan, calc]
triggers: [illustrate, illustration, draw me, sketch, infographic, explain visually, mockup, prototype, wireframe, design card, ui card, svg]
requires_tools: []
requires_context: []
allowed_tools: []
allowed_blocks: [svg_illustration, html_card]
prompt_modules: []
token_budget: 1500
---

# Illustrations and UI previews

## 1. When to use each block
- svg_illustration: a picture that makes an idea click. Money flows, how interest compounds, a break-even point, a budget split, a simple process, a concept diagram for teaching, a simple icon or badge.
- html_card: something that looks like a piece of an app or page: a pricing card, a button set, a settings row, a signup form look, a small landing section, a dashboard tile. It is a static preview. Buttons and links do nothing.
- Prefer chart or diagram blocks (visual-output skill) for real data plots and strict flowcharts. Use svg_illustration when you need freedom the chart blocks do not give.
- Always add a short paragraph that explains what the picture shows and how to read it. The picture never replaces the explanation.

## 2. Hard rules for svg_illustration
- One complete <svg> with a viewBox (for example viewBox="0 0 400 240"). No width or height attributes.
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
