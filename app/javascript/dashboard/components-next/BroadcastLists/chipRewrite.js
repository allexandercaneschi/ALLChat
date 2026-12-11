// ALLChat: the broadcast message box can be rewritten by Chip (the editor's
// AI). The text carries variables such as {{nome}} and {{empresa}}, which are
// filled per contact at send time, so a rewrite that drops or alters one would
// send a broken message to the whole list. These helpers catch that.

// Operations Chip answers without a conversation (see Captain::RewriteService).
export const CHIP_REWRITE_OPERATIONS = [
  'fix_spelling_grammar',
  'professional',
  'friendly',
  'casual',
  'confident',
  'straightforward',
];

const VARIABLE_PATTERN = /\{\{\s*[\w.]+\s*\}\}/g;

const normalize = variable => variable.replace(/\s+/g, '');

// Variables of the original text that the rewritten text no longer carries,
// counted per occurrence: "{{nome}} ... {{nome}}" needs both back.
export const lostVariables = (original, rewritten) => {
  const remaining = (rewritten.match(VARIABLE_PATTERN) || []).map(normalize);
  const lost = [];
  (original.match(VARIABLE_PATTERN) || []).map(normalize).forEach(variable => {
    const index = remaining.indexOf(variable);
    if (index === -1) {
      if (!lost.includes(variable)) lost.push(variable);
    } else {
      remaining.splice(index, 1);
    }
  });
  return lost;
};
