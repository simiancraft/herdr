# Sheet pane header with address

Herdr's sheet pane header, with the terminal's address at its right edge. Click the address and a line that names that terminal is on the clipboard, ready to paste to another agent: `hc terminal laptop/t4 ("reviewer")`.

![Sheet pane header with address](preview.png)

## What you see

- The header of Herdr's shipped `sheet-pane` mod, unchanged in size, colors, and type: the program's icon, its name, its folder and branch, and its status.
- At the right edge, the terminal's address in the terminal font at 11.5px: `t4` for a terminal on this computer, `machine/t4` for one elsewhere. When the terminal has an `hc` name, that comes first: `reviewer · t4`.
- The address is `muted` in the focused pane and `dim` in the others.

## How it behaves

- **Agent status** is the shipped header's: a spinner while working, "Needs you" when blocked, a dot when done, nothing when idle. It sits left of the address.
- **Hovering the header** opens the split, zoom, and close buttons to the left of the address. The address does not move.
- **Hovering the address** gives it a background and the tooltip "Copy for another agent".
- **Clicking the address** copies one line and shows `copied · reviewer · t4` until the pointer leaves the header. It does not focus the pane.
- **Clicking the rest of the header** focuses the pane, as shipped.

The copied line is `hc terminal <address> ("<title>")`:

- A terminal on this computer gets this core's own name in front (`laptop/t4`), since a bare `t4` is a different terminal on every machine.
- A machine that this computer knows by another name also gives its own: `hc terminal desk/t4 ("reviewer"; host studio-desktop)`.
- The title is the pane's given name, else the terminal's `hc` name, else the title its program set. Control characters and line breaks become spaces, double quotes become single, and it stops at 60 characters.

## Built from

- `mods/sheet-pane-address/main.js`, compiled from TypeScript (`src/mods/sheet-pane-address/` in the repository; edit it there): a modified copy of the `sheet-pane` mod from Herdr 0.1.21. It uses the icons of the shipped `pane` and `workspace-chrome` mods.
- The copied line comes from plain functions in `target.ts`, tested in `tests/mods/sheet-pane-address/`.
- From the `herdr` module: `panes`, `props`, `terminals`, `settings`, `theme`, `home`, `run`, and `hc`. The clipboard is `cx.write_to_clipboard`.
- **It runs a program:** each click runs `hc server status` (this core's name) and `hc machine ls` (the other machines' names). Neither changes anything. If `hc` can't answer, the address is copied as shown.
- It reads no files outside its folder and does not reach the network itself.

To use it, set the mod in your layout's pane header, on a copy of the layout (`layout.clone`):

```json
"pane": { "header": { "content": { "mod": "sheet-pane-address" } } }
```

## Watch out

- **Keep the address last in the row.** The buttons appear on hover. With the address before them, they push it aside and leave close under the pointer, so a click meant for the address closes the pane. `herdr-app check` does not catch this; a real click does.
- **The copied state must not be narrower than the address,** or the row shrinks and the second click of a double-click lands on close.
- **A title is untrusted text.** Any program can set it, and a line break in it would submit the prompt it is pasted into.
- A core answers to its own name and to the names it gave other machines, not to the names they gave it. That is why the line carries the host when the two differ.
- In a narrow pane, Herdr's own drag grip, at the top center, can cover one of the buttons.
- It is a copy: later changes to the shipped `sheet-pane` do not reach it.

## Done when

- `herdr-app check` passes on the mod.
- Every terminal pane shows its address at the right edge, and a named terminal shows its name first.
- With the pointer on the address, the buttons open to its left and the address stays where it was.
- Three quick clicks on either end of the address leave the pane open.
- The pasted line has no line break, and `hc get` with its address finds the terminal, from this computer and from one that knows it by the same name.
