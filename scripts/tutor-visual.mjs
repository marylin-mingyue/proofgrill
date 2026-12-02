const shapeCoordinates = { dot: 2, open: 2, circle: 3, line: 4, dash: 4, arrow: 4, curve: 6, area: 8, label: 2, math: 2 };
const markLimit = 18;
const markId = /^m[1-9]\d{0,3}$/;
const clip = (value, length) => typeof value === 'string' ? value.trim().slice(0, length) : '';

function parseMark(row) {
  if (typeof row !== 'string' || row.length > 180) return null;
  const [kind, color, ...values] = row.trim().split(/\s+/);
  if (!Object.hasOwn(shapeCoordinates, kind) || !['ink', 'blue', 'green', 'amber'].includes(color)) return null;
  const count = shapeCoordinates[kind];
  const coords = values.slice(0, count).map(Number);
  if (coords.length !== count || coords.some(value => !Number.isInteger(value) || value < 4 || value > 96)) return null;
  if (kind === 'circle' && coords[2] > 19) return null;
  const takesText = kind === 'label' || kind === 'math';
  if (takesText ? values.length === count : values.length !== count) return null;
  return { kind, color, coords, text: values.slice(count).join(' ') };
}

function drawing(visual, steps, previous) {
  const title = clip(visual.title, 65) || previous?.title;
  const description = clip(visual.description, 240) || previous?.description;
  return title && description && steps.length && steps.length <= markLimit ? { title, description, steps } : null;
}

function writeMark(mark) {
  return [mark.kind, mark.color, ...mark.coords, mark.text].join(' ').trimEnd();
}

export function prepareVisual(visual) {
  if (!Array.isArray(visual?.steps) || visual.steps.length > markLimit) return null;
  // Older notes may have no IDs. Reserve existing ones before assigning the missing ones.
  const reserved = new Set(visual.steps.map(mark => mark?.id).filter(id => typeof id === 'string' && markId.test(id)));
  const emitted = new Set();
  let next = 1;
  const steps = [];
  for (const mark of visual.steps) {
    if (!Array.isArray(mark?.coords) || mark.coords.length > 8) return null;
    const shape = parseMark(writeMark({ ...mark, text: clip(mark.text, 145) }));
    if (!shape) return null;
    let id = mark.id;
    if (!reserved.has(id) || emitted.has(id)) {
      while (reserved.has('m' + next)) next++;
      id = 'm' + next++;
    }
    emitted.add(id);
    steps.push(id + ' ' + writeMark(shape));
  }
  return drawing(visual, steps);
}

function editDrawing(visual, previous) {
  if (!previous || visual.steps.length > 6) return null;
  const shapes = new Map(previous.steps.map(row => {
    const separator = row.indexOf(' ');
    const id = row.slice(0, separator);
    return [id, { id, ...parseMark(row.slice(separator + 1)) }];
  }));
  const existing = new Set(shapes.keys());
  let next = Math.max(...Array.from(existing, id => Number(id.slice(1)))) + 1;
  const touched = new Set();
  for (const row of visual.steps) {
    if (typeof row !== 'string') return null;
    if (row.startsWith('add ')) {
      const shape = parseMark(row.slice(4));
      if (!shape || next > 9999) return null;
      const id = 'm' + next++;
      shapes.set(id, { id, ...shape });
      continue;
    }
    const match = /^(replace|remove) (m[1-9]\d{0,3})(?: (.+))?$/.exec(row);
    if (!match || !existing.has(match[2]) || touched.has(match[2])) return null;
    const [, action, id, replacement] = match;
    touched.add(id);
    if (action === 'remove' && !replacement) shapes.delete(id);
    else {
      const shape = action === 'replace' && parseMark(replacement);
      if (!shape) return null;
      shapes.set(id, { id, ...shape });
    }
  }
  return visual.steps.length ? drawing(visual, [...shapes.values()], previous) : null;
}

export function cleanTutorVisual(visual, mode, previous) {
  if (!Array.isArray(visual?.steps) || visual.steps.length > markLimit) return null;
  if (mode === 'edit') return editDrawing(visual, previous);
  if (mode !== 'new') return null;
  const steps = visual.steps.map((row, index) => {
    const shape = parseMark(row);
    return shape && { id: 'm' + (index + 1), ...shape };
  });
  return steps.every(Boolean) ? drawing(visual, steps) : null;
}
