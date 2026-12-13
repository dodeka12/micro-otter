# Demo collections

A demo collection is a finished program that ships with Micro-Otter: graphs, settings and a short
description, ready to open. A demo is the fastest way to see how a working collection is built, and
the copy you open is yours — edit it, rename it, export it or delete it like any other collection.

## Opening a demo

1. Open the hamburger menu in the title bar.
2. Choose **Browse Demos**, the row directly under **Upload to Device**.
3. Pick a demo and confirm.

The new collection becomes the active one. Your existing collections are never overwritten: a title
that is already taken gets a number, so inserting the same demo twice gives you `Basics` and
`Basics (2)`.

On the first start after a release, a welcome dialog offers one demo directly. Dismissing it is fine;
the picker is always in the menu.

## The demo list

| Column | Meaning |
|---|---|
| Title | the demo's name |
| Tags | free-text labels such as `led` or `sensor`; type one in the filter to narrow the list |
| Author | who wrote the demo |
| Status | why a demo cannot be opened in your current setup |

Click a column header to sort; type in the filter box above the list to narrow it down.

A greyed-out row cannot be inserted right now, and the Status column says why: the demo needs a
device runtime that is not loaded, a different target board, or a node type your build does not
have. Selecting a row is disabled until it is available, so you can never end up with a collection
that cannot be built.

## What a demo brings with it

A demo arrives as an ordinary collection with:

- the graphs, nodes and connections of the demo, exactly as its author built them;
- the author's description, tags, author, licence and licence URL, visible in
  [Collection Settings](settings-view.md);
- a source line that names the demo it was based on, so you can always tell where a collection came
  from;
- a clean version and an empty undo history — the past of the demo's own copy is not yours.

A demo does not carry a record of a successful run: the *Verified Run* section stays empty until you
record one yourself on your own device.

## Language

The demo *list* follows your interface language; a demo's own title, description and tags do not.
They are the words its author wrote, so they read the same in every language.
