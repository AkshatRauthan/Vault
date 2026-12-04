# Vault design guide: Signal

All values (colour, type, spacing, radius, sizing) live in `vault-signal-tokens.css`. This guide names tokens and rules only. If a value changes, change it there.

## Thesis
Minimal, focused and professional. One task per screen on soft paper tones. This is an original system for Vault, with Resend as a mood reference.

## Colour
| Use | Token |
| --- | --- |
| Page background | `--bg` |
| Panels | `--pan` |
| Selected or sunken areas | `--sunk` |
| Text and primary button fill | `--ink` |
| Supporting text | `--mut` |
| Text on primary button | `--on` |
| Dividers | `--line` |
| Input and button borders | `--ctl` |
| Success text and background | `--ok`, `--okbg` |

- No pure white or pure black in the interface. PDF pages keep their own colours.
- Components never use raw colour values.
- Warning and danger tokens are to be added with the first screen that needs them.

## Type
`--font-ui` for the interface, `--font-hash` for fingerprints only. Sizes come from `--text-sm` to `--text-xl`. The largest size scales with the screen.

## Layout and responsiveness
- Design for the narrowest phone first, then let content spread.
- One column, capped at `--measure`.
- Prefer wrapping flex and grid layouts over fixed widths. Use fluid spacing tokens.
- On small screens: navigation takes its own full row, the main action spans the width, and record labels stack above values.
- Long fingerprints and filenames wrap. The page never scrolls sideways.
- Wide tables scroll inside their own container.
- Nothing depends on hover. Controls are at least `--tap` high.
- CSS variables do not work inside media queries, so the single small-screen breakpoint is defined in the stylesheet.

## Shape and components
- `--radius-control` for controls, `--radius-panel` for panels. A dashed border only for the drop area.
- One primary button per view.
- Status always has a word and a symbol.
- Visible focus on every control.
- Destructive actions show their impact and ask for confirmation.
- Design empty, loading, error and success states.

## Motion
Short, and only in response to an action. Respect reduced motion.

## Accessibility
Meet WCAG 2.2 AA contrast and keyboard operation.

## Avoid
Gradient washes, identical feature cards, shield or lock illustrations, decorative badges, fade-in on scroll.
