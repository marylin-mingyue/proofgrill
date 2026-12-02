// Decode completed top-level string fields. The visual follows the speech
// fields and is validated separately after the full JSON object arrives.
export function completedSpeechFields(text) {
  const fields = Object.create(null);
  const literal = /"(?:\\[\s\S]|[^"\\])*"/y;
  let offset = 0;
  const whitespace = () => {
    while (/\s/.test(text[offset] ?? '')) offset++;
  };
  const string = () => {
    literal.lastIndex = offset;
    const match = literal.exec(text);
    if (!match) return null;
    offset = literal.lastIndex;
    try { return JSON.parse(match[0]); } catch { return null; }
  };

  whitespace();
  if (text[offset++] !== '{') return fields;
  while (offset < text.length) {
    whitespace();
    const name = string();
    if (name === null || name === 'visual') break;
    whitespace();
    if (text[offset++] !== ':') break;
    whitespace();
    const value = string();
    if (value === null) break;
    whitespace();
    if (offset < text.length && text[offset] !== ',' && text[offset] !== '}') break;
    fields[name] = value;
    if (text[offset++] !== ',') break;
  }
  return fields;
}
