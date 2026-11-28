# DexCalc Agent ↔ Android v1.1 golden fixtures

This directory is the shared golden-fixture source of truth for the backend adapter and Android renderer.

## Contents

There are 33 canonical/wire pairs (66 JSON files). For each block type:

- `<block>.canonical.json`: strict backend/model response before the Android adapter.
- `<block>.wire.json`: exact Android-facing response after the adapter.

Block types:

`action_buttons`, `bundle`, `calculation_card`, `chart`, `checklist`, `citation`, `code`, `connector`, `copy_card`, `diagram`, `document_reference`, `document_summary`, `download`, `draft`, `election`, `error_card`, `file_artifact`, `heading`, `images`, `interactive_calculator`, `list`, `map`, `metrics`, `options`, `paragraph`, `partial_result`, `plan_preview`, `recipe`, `schedule_preview`, `sports`, `table`, `website`, `website_preview`.

## Android builder instructions

1. Parse every `*.wire.json` fixture using the production response parser.
2. Exercise the renderer for every fixture and assert that it does not crash.
3. Preserve nullable and unknown-field tolerant behaviour from Sync Contract v1.1.
4. Do not rename canonical backend fields to match Android. The adapter owns the conversion.
5. Report any parser/render mismatch with the fixture filename and JSON path.

## Verification

Backend test: `normalizeAndroidRendererResponse(canonical) == wire` for every pair.

Android test: every wire fixture parses and renders without error.

The backend fixtures are generated examples and are not production user records.
