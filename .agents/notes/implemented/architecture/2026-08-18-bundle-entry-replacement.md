# Agent Note: Bundle patches replace complete entries by identity

Status: implemented

English | [中文](2026-08-18-bundle-entry-replacement.zh.md)

## Problem

Bundle layers could insert a Loader row or override fields on an existing row, but they could not replace the plugin mounted at an existing id. The patch-level `name` was already an optional identity matcher, so writing a different `name` only made the patch skip. Inserting the new plugin under the same id produced a duplicate-entry boot failure; inserting it under a second id left both plugins mounted, which is invalid for single-owner seams such as the agent loop. An out-of-tree bundle needed a dumpable, reversible operation that replaces exactly one row and fails when another layer already claimed that row.

## Decision

`@deepseek-ai/cordis-plugin-include` exposes `PatchOptions.replace` as the complete replacement `EntryOptions` without `id`. A replacement patch must carry outer `id` and `name`; `id` selects the row and stays stable, while `name` is the expected current plugin identity. The replacement supplies every remaining field, so stale `config`, `inject`, `group`, or `disabled` values from the old owner cannot leak into the new plugin.

```yaml
- id: agent-loop
  name: '@deepseek-ai/dsh-agent-loop'
  replace:
    name: '@ezone/dsh-agent-opencode'
    config:
      runtime: opencode
```

Replacement is strict. A missing target, mismatched current name, replacement that declares its own id, or a patch that mixes `replace` with `insert` or outer override fields throws during composition. Ordinary id-targeted overrides keep their warning-and-skip behavior because one shared overlay can legitimately mention a row that exists only on another surface. Two replacement bundles that both expect the original plugin therefore fail on the second layer instead of silently choosing an owner.

The operation lives in `applyEntryPatches`, the one composition function used by boot, profile flag derivation, hot reload, and `--dump-config`. It mutates the detached target object in place so its list position and id stay stable, removes the old row's nested ids from the same-pass index, and indexes the replacement row for later layers. The existing Loader same-id update path transactionally imports the new plugin and rolls back on lifecycle failure. Removing or uninstalling the replacement layer simply recomposes from the untouched source row and restores the original plugin.

## Alternatives considered

**Insert a second row and disable the default.** Rejected because it represents two owners, can still mount both after a stale disable, and collides when the same id is reused. A single-row seam makes the exclusivity structural.

**Make the patch-level `name` field writable.** Rejected because `name` is an established optional matcher used to avoid applying an override to the wrong plugin. Changing its meaning would silently weaken existing patches and remove the conflict check this feature needs.

**Merge a replacement into the old row.** Rejected because inherited injection, group, disabled, or configuration fields belong to the old plugin and may be invalid for the replacement. Replacement is a complete row, not another override spelling.

**Expose imperative Loader mutation to bundles.** Rejected because an imperative hook would not appear in `--dump-config`, would need a second rollback and hot-reload protocol, and would make uninstall restoration depend on plugin cleanup rather than layer recomposition.

## Verification

`packages/boot/app-boot/tests/profile.spec.ts` pins one-row composition, exact field replacement, restoration without the layer, and a second claimant's fail-loud conflict. `config-reload.spec.ts` boots real base and replacement modules, then removes the layer and observes replacement disposal plus base activation. `config-dump.spec.ts` proves the offline dump emits the same single replacement row and attributes it to the replacing layer. Existing Loader replacement characterization tests continue to own import-before-dispose and rollback behavior.

## Consequences

- External bundles can replace a single-owner runtime plugin without copying the profile, adding a second factory, or editing Harness persistence.
- Replacement bundles are intentionally coupled to the expected plugin package name. An upstream rename or prior replacement is a review-required incompatibility and stops boot instead of falling back.
- Uninstall and hot removal restore the lower layer automatically because patch application remains detached and repeatable.
- The vendored Include package now carries one additional local divergence, recorded in `vendor/README.md` for future upstream synchronization.
