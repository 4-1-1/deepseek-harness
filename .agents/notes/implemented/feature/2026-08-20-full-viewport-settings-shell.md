# Agent Note: Full-viewport settings shell

Status: implemented

English | [中文](2026-08-20-full-viewport-settings-shell.zh.md)

## Problem

The settings shell displayed every registered `settings.section` inside an 800-pixel centered panel. That size constrained long catalogs and composition editors, while the section registry was expanding to include models, agent presets, plugins, and product integrations. Individual registrants cannot correct the shared geometry without reaching into DOM and styles owned by the shell.

## Decision

`ui-settings-general` renders the settings dialog as a full-viewport panel. A 224-pixel navigation rail remains fixed on the left, the header and close control remain fixed in the content column, and only the active section scrolls. The rail uses the layer-1 surface and a semantic divider; the content column uses the layer-2 surface.

The panel keeps its dialog semantics, section ledger, local active-section state, header close button, and Escape close path. It has no outside-click path because a full-viewport panel exposes no outside surface. Feature packages continue to contribute pages exclusively through `settings.section`; the change adds no section-specific layout API and no plugin override.

## Alternatives considered

**Let individual settings plugins stretch the shell.** Rejected because registrants do not own the settings panel and would need private DOM or global CSS coupling.

**Keep the centered panel and only increase its maximum width.** Rejected because viewport height and stable navigation matter as much as width for long lists and editors, and another fixed maximum would retain the same constraint at larger window sizes.

**Turn Settings into a routed application page.** Rejected because the existing trigger, dialog lifecycle, and section registry already provide the required navigation; adding route state would widen the change without adding a current capability.

## Consequences

Every current and future settings section receives the available desktop viewport while preserving its own presentation and state ownership. Opening Settings temporarily covers the conversation instead of showing it behind a mask, and closing returns to the unchanged application state. Component coverage pins the remaining close paths, while the assembled browser scenario asserts that the dialog bounds equal the viewport and continues to exercise section switching and Host-backed settings writes.
