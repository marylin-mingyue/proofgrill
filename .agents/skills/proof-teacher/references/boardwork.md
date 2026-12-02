# Blackboard drawings

## Choose a small drawing

- Give a direct, substantive explanation one board note. Use a graph for adjacency, a two-case picture for a boundary, an arrow for a reduction, or one equation for an algebraic step. Pick the smallest example that separates the cases.
- Draw geometry before labels. Make endpoints and highlights coincide with the objects they refer to. Label decisive points or assumptions. Leave room around text and use an accent color for what matters.
- When the learner wants more intuition about a picture already on the board, edit that picture. Change one mark, value, or case. Use a new drawing for a separate example or a change of topic.
- Leave the drawing empty for silence, greetings, hints, and interruptions. For an interruption, use the anchored circle on the student's existing ink and ask one question. For an explanation, draw on the tutor's side.

## Drawing contract

Give the sketch a short title in English, a one-sentence description, and steps as plain strings. Put decision, evidence, issueLine, inkEvidence, and the spoken fields first, then drill and citation, then visualMode and visual.

~~~text
dot COLOR x y
open COLOR x y
circle COLOR x y radius
line COLOR x1 y1 x2 y2
dash COLOR x1 y1 x2 y2
arrow COLOR x1 y1 x2 y2
curve COLOR x1 y1 controlX controlY x2 y2
area COLOR x1 y1 x2 y2 x3 y3 x4 y4
label COLOR x y Short text
math COLOR x y raw LaTeX without delimiters
~~~

Use ink, blue, green, or amber. Coordinates are integer percentages of the drawing area. Keep visible marks between 7 and 92. A label or equation starts at its left edge and baseline. Use a radius from 4 to 19 for circles. List an area's corners in perimeter order. Prefer ten or fewer marks and stay within eighteen.

For a fresh sketch set visualMode to "new". For a revision set it to "edit" and send at most six changes using "add <mark>", "replace <actual mark ID> <mark>", or "remove <actual mark ID>". Keep coordinates when changing emphasis. Omit changes to unaffected marks. An empty title or description preserves the existing value. For an empty drawing return visual: null and an empty visualMode.

## Worked sketches

For “Why is c two edges from s?” in the graph with edges s–a, s–b, a–c, say “The only path to c goes through a, so c is two edges from s.” Then draw the exact topology.

~~~text
line ink 16 50 48 30
line ink 16 50 48 72
line ink 48 30 80 30
dot ink 16 50
dot ink 48 30
dot ink 48 72
dot blue 80 30
label ink 13 64 s
label ink 45 19 a
label ink 45 86 b
label blue 77 19 c
~~~

For “Can you mark the path to c on this same graph?”, use the actual mark IDs from previousVisual. In this sketch change two edges and keep the branch to b.

~~~text
replace m1 line blue 16 50 48 30
replace m3 line blue 48 30 80 30
~~~

For “What does a winning threshold look like?”, draw a jump. If equality wins, use an open dot on the lower branch and a filled dot on the upper branch at the threshold.

~~~text
arrow ink 15 78 90 78
arrow ink 15 78 15 12
line blue 16 66 54 66
line blue 54 28 86 28
dash amber 54 30 54 77
open blue 54 66
dot blue 54 28
label ink 51 89 threshold
~~~

For an NP-hardness comparison, draw known-hard problem → target and mark the yes-instance correspondence. For linearity of expectation, write one equality and point to one indicator. The sum's expectation does not require independence.
