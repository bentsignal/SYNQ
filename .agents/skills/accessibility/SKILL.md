---
name: accessibility
description: Use whenever you add or change UI in any way, on any platform. Not for backend, CLI, or other work without a UI.
---

# Accessibility

Build accessibility in while you build the UI. Every screen, control, and
state you add or change has to work for someone using a screen reader,
the largest text size, high contrast, reduced motion, or no touch screen at
all. Check that it does before you hand the work back.

## Use everything you know

You know more about accessibility than this file can hold. Apply all of
it: current WCAG, the platform's own guidelines (Apple's Human Interface
Guidelines, Material Design, the WAI-ARIA Authoring Practices), and the
platform's accessibility APIs as they stand today. Those change over time,
so this skill doesn't restate them. When you aren't sure what the current
guidance says, look it up instead of guessing.

The areas below are examples to jog your memory. They are not a checklist,
and a problem outside them still counts.

- Screen readers. Every control has a name, a role, and its current state.
  The reading order matches what's on screen, decoration stays silent, and
  changes people need to know about get announced.
- Large text. Text follows the system text size up to the largest
  accessibility sizes, and the layout grows to fit. Nothing important gets
  clipped, truncated, or overlapped.
- Contrast and color. Text and controls stay readable in light and dark
  appearance and with Increase Contrast on. Color is never the only way
  something is shown.
- Motion. With Reduce Motion on, motion that isn't essential stops or turns
  into a fade.
- Input other than touch. Voice Control, Switch Control, Full Keyboard
  Access, a keyboard on the web. People can reach, see the focus on, and
  activate everything they could tap, and targets are big enough to hit.
- Hands-free use, where the product supports it: voice assistants,
  Shortcuts, car displays.

## Lean on the platform

Native components, system text styles, and semantic colors handle most of
this for you. A system button already has a role, grows with the text
size, and adapts to dark mode and Increase Contrast. Use them first. A
custom control has to do all of that by hand, so build one only when the
native one can't do the job, and then give it everything the native one
would have had.

## Verify before you hand it back

Try the changed UI the way people will use it:

- Go through it with the screen reader on. Listen to what each element
  says, and use every control without looking.
- Set the largest text size the platform offers, accessibility sizes
  included, and look at every changed screen.
- Look at it in light and dark appearance, with Increase Contrast on where
  the platform has it.
- If anything moves, turn on Reduce Motion and watch it again.
- Run whatever automated checks the project or platform has (an
  accessibility audit, axe, lint rules). They catch a small share of
  problems, so they back up the manual pass and don't replace it.

Fix what you find. Then say in the PR or handoff what you checked: which
settings, on which screens, and what you fixed. If you couldn't check
something, say so and why, so the person you hand it to can.
