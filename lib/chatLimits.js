export const MAX_MESSAGE_LENGTH = 8000;
export const MAX_HISTORY_MESSAGES = 20;
export const MAX_HISTORY_CHARACTERS = 24000;

export function validateMessage(value) {
  if (typeof value !== 'string') return { error: 'Message must be text.' };

  const message = value.trim();
  if (!message) return { error: 'A message is required.' };
  if (message.length > MAX_MESSAGE_LENGTH) {
    return { error: `Messages must be ${MAX_MESSAGE_LENGTH} characters or fewer.` };
  }

  return { message };
}

export function selectModelHistory(messages) {
  const selected = [];
  let characterCount = 0;

  for (let index = messages.length - 1; index >= 0 && selected.length < MAX_HISTORY_MESSAGES; index -= 1) {
    const message = messages[index];
    if (characterCount + message.content.length > MAX_HISTORY_CHARACTERS) break;
    selected.unshift(message);
    characterCount += message.content.length;
  }

  while (selected[0]?.role === 'assistant') selected.shift();
  return selected;
}
