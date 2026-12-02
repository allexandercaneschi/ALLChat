import MarkdownIt from 'markdown-it';
import { CHANNEL_KINDS } from 'dashboard/stores/internalChat';

const { linkify } = new MarkdownIt();
const LINK_SCHEMAS = ['http:', 'https:', 'ftp:', 'mailto:'];

// Addresses written with a scheme (and e-mails), or starting with "www.". Other bare names are left
// alone, because file names such as "leiame.md" or "script.sh" look like domains.
const isLink = match =>
  LINK_SCHEMAS.includes(match.schema) ||
  (!match.schema && /^www\./i.test(match.raw));

// Splits a message into parts ({ text } or { text, href }) so web and e-mail addresses can be shown as
// links. The message stays plain text: nothing in it is interpreted as HTML or formatting.
export const splitLinks = content => {
  const parts = [];
  let end = 0;
  (linkify.match(content) || []).filter(isLink).forEach(match => {
    if (match.index > end) {
      parts.push({ text: content.slice(end, match.index) });
    }
    parts.push({ text: match.raw, href: match.url });
    end = match.lastIndex;
  });
  if (end < content.length) parts.push({ text: content.slice(end) });
  return parts;
};

// Name shown for a channel: the other person of a direct chat, the team name or the company name.
export const getChannelTitle = channel => {
  if (channel.kind === CHANNEL_KINDS.TEAM_ROOM) return channel.team?.name || '';
  if (channel.kind === CHANNEL_KINDS.COMPANY_ROOM) return channel.name || '';
  return channel.user?.name || '';
};

// Agents the current agent can start a direct chat with, filtered by name.
export const filterAgentsForChat = (agents, currentUserId, query) => {
  const search = query.trim().toLowerCase();
  return agents.filter(
    agent =>
      agent.id !== currentUserId && agent.name.toLowerCase().includes(search)
  );
};
