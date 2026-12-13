# Changes since version 1.50.0

## New Features

- **A documentation area resizes from six directions.** The box could only be resized from its
  bottom-right corner, so a note could only grow down and to the right: making it taller upward was
  impossible, and shrinking it from the top-left meant moving the box first. The pointer now grabs the
  bottom-right, top-right and bottom-left corners and the left, right and bottom edges; the opposite
  edges stay pinned, the grabbed edge follows the pointer, grid snap rounds that edge rather than the
  size, and the box neither shrinks through its minimum nor slips past the world origin. The three
  corners carry a visible grip and the cursor names the direction. The top-left corner and the top edge
  are unchanged on purpose — the burger button sits in the one and the title bar in the other, and both
  still move the box.
- **The body text has an Extra Large preset.** The font menu stopped at Large, which is small for a
  box whose text is read from a distance. Extra Large now follows Large in the menu at 18px, headings
  keep their relative steps above it, and the title keeps its fixed size. Existing boxes keep reading
  as Normal, and an unrecognised stored value still falls back to it.

## Bug Fixes

- **A selected documentation area is now visible above the nodes it contains.** The box's border and
  its corner grips were drawn under the node canvas, so any node lying over the box hid the frame and
  the handle that show it is selected and where it can be grabbed — the cursor offered a resize the
  user could not see. The selected box now draws a 2.5px frame and carries its three grips on the layer
  above the nodes, and its resize band takes an ordinary left press there, Shift and Alt excepted. Only
  the selected box changes appearance and press order; every other box keeps its old look. The one cost:
  while a box is selected, a node port, control or body inside its band needs the selection released
  first.
- **A resize no longer slides the whole box near the origin.** Clamping pulled the box's position
  toward the world origin without compensating its size, so a drag that reached the origin moved the
  edge that was supposed to stay put. The clamp now limits only the edge being dragged and recomputes
  the size from the anchored edge.
