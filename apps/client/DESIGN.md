# Unsora UI rules

The web app follows one small set of rules so every page looks like the same
product. Tokens live in `app/globals.css`; primitives in `components/ui/`.
When a page needs something these rules don't cover, extend a primitive
instead of styling around it.

## Color

- **Neutral by default.** Warm paper canvas (`background`), white panels
  (`card`), ink text (`foreground`), grey for secondary text
  (`muted-foreground`).
- **One accent: green** (`primary`, same as `brand`). It marks:
  - the main action on a screen (a `default` Button),
  - what's selected or active (current tab, chosen chip, checked toggle),
  - focus rings.
  Never use it for decoration, headings or large fills.
- **Status:** success green, warning amber, destructive red. Use the
  `*-subtle` fills for badges and banners.
- **Ink fills** (`bg-foreground`) are not for buttons, tabs or selection.
  Keep them to tooltips and badges drawn over media.
- No gradients on cards or buttons.

## Buttons

Always `<Button>` (or `buttonVariants()` on a `<Link>`). A raw `<button>` is
only for things that aren't buttons visually: selectable tiles, chips, list
rows, editor canvases. Never restyle a raw `<button>` to look like a Button.

| Variant | Use for |
|---|---|
| `default` | The main action. **At most one per view.** The sidebar's New post counts on pages that have it, so page headers don't repeat it. |
| `outline` | Secondary actions next to a main one, and standalone actions in cards. |
| `ghost` | Toolbars, icon-only buttons, inline "Add" / "Fill" row actions, Cancel in dialogs that also have Back. |
| `destructive` | **Every** delete, remove, disconnect, revoke and cancel-subscription action, both inline and the confirm button in its dialog. |
| `link` | Inline text actions inside a sentence. |

Sizes: `default` in page headers, forms and dialogs; `sm` inside cards, rows
and toolbars; `xs` in dense rows and chips; `lg` only on full-page flows
(auth, onboarding). Icon-only buttons use the `icon*` sizes and always carry
an `aria-label`.

Don't override a Button's height, padding, radius, colors or font with
`className`; pick a variant and size. Width (`w-full`) and margins are fine.
No `rounded-full` buttons. The one exception is the raised New post button in
the phone bottom bar, the standard mobile pattern.

## Tabs

Two styles, by job:

- **Switch between views or modes** (Calendar / Queue / Posts, Week / Month,
  Video / Photos, 7 / 30 / 90 days, Plans / Credit top-ups): `<Tabs>` with
  the default segmented list.
- **Filter a list** (All / Scheduled / Drafts, with counts): `variant="line"`.

No other tab styles.

## Type and labels

- Section titles: `text-base font-medium` (or `PageSection`), with an optional
  one-line `text-sm text-muted-foreground` description. Only add the
  description when it says something the title doesn't.
- No uppercase, letter-spaced or monospace "eyebrow" labels (`tracking-[…]
  uppercase`, `font-mono` micro-labels) above titles or lists. Use a plain
  `text-sm font-medium` label, or nothing.
- No decorative dots or icons in front of labels.

## Surfaces

- Cards: `bg-card` with a hairline ring or border; no shadow beyond `shadow-xs`.
- Highlight a recommended option with `ring-2 ring-primary` and a `<Badge>`,
  not a dark or gradient card.
- Badges: `<Badge>` variants only.
