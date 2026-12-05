export const DEFAULT_LIMITS = Object.freeze({
  maxMessages: 100,
  maxMessageChars: 16_000,
  maxTotalChars: 200_000,
  maxConversationIdChars: 128,
});

// Clients may never send a system message; only these roles pass.
const ROLES = new Set(['user', 'assistant']);
const LOCALE_RE = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const fail = (reason) => ({ ok: false, reason });

/**
 * Validates and normalizes a chat request body. On success `value` holds only
 * conversationId, messages (role and content only) and, if valid, locale.
 * Failure reasons are fixed codes and never echo request content.
 */
export function validateChatRequest(body, limits = DEFAULT_LIMITS) {
  const lim = { ...DEFAULT_LIMITS, ...limits };
  if (!isObject(body)) return fail('not_object');

  const { conversationId, locale, messages } = body;
  if (
    typeof conversationId !== 'string' ||
    conversationId.length === 0 ||
    conversationId.length > lim.maxConversationIdChars
  ) {
    return fail('conversation_id');
  }
  if (!Array.isArray(messages)) return fail('messages_missing');
  if (messages.length === 0) return fail('messages_empty');
  if (messages.length > lim.maxMessages) return fail('too_many_messages');

  let total = 0;
  const clean = [];
  for (const m of messages) {
    if (!isObject(m)) return fail('message_invalid');
    if (typeof m.role !== 'string' || !ROLES.has(m.role)) return fail('role_invalid');
    if (typeof m.content !== 'string') return fail('content_invalid');
    if (m.content.trim().length === 0) return fail('content_empty');
    if (m.content.length > lim.maxMessageChars) return fail('content_too_long');
    total += m.content.length;
    if (total > lim.maxTotalChars) return fail('total_too_long');
    clean.push({ role: m.role, content: m.content });
  }

  const value = { conversationId, messages: clean };
  if (typeof locale === 'string' && locale.length <= 35 && LOCALE_RE.test(locale)) {
    value.locale = locale;
  }
  return { ok: true, value };
}
