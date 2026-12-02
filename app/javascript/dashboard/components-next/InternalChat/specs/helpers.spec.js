import { getChannelTitle, filterAgentsForChat, splitLinks } from '../helpers';

describe('InternalChat helpers', () => {
  describe('getChannelTitle', () => {
    it('returns the other person for a direct channel', () => {
      const channel = { kind: 'direct', user: { name: 'Bruno' } };
      expect(getChannelTitle(channel)).toBe('Bruno');
    });

    it('returns the company name for the company room', () => {
      const channel = { kind: 'company_room', name: 'ALL Tecnologias' };
      expect(getChannelTitle(channel)).toBe('ALL Tecnologias');
    });

    it('returns the team name for a team room', () => {
      const channel = { kind: 'team_room', team: { name: 'suporte' } };
      expect(getChannelTitle(channel)).toBe('suporte');
    });
  });

  describe('filterAgentsForChat', () => {
    const agents = [
      { id: 1, name: 'Ana' },
      { id: 2, name: 'Bruno' },
      { id: 3, name: 'Brenda' },
    ];

    it('leaves the current agent out', () => {
      expect(filterAgentsForChat(agents, 1, '').map(a => a.id)).toEqual([2, 3]);
    });

    it('filters by name ignoring case and spaces around', () => {
      expect(filterAgentsForChat(agents, 1, ' BRU ').map(a => a.id)).toEqual([
        2,
      ]);
    });
  });
});

describe('splitLinks', () => {
  const links = content => splitLinks(content).filter(part => part.href);

  it('keeps a text without addresses as a single part', () => {
    expect(splitLinks('sem link aqui')).toEqual([{ text: 'sem link aqui' }]);
    expect(splitLinks('')).toEqual([]);
  });

  it('marks addresses and e-mails, keeping the rest of the text', () => {
    expect(
      splitLinks('veja https://exemplo.com/a?b=1, ou suporte@exemplo.com.')
    ).toEqual([
      { text: 'veja ' },
      { text: 'https://exemplo.com/a?b=1', href: 'https://exemplo.com/a?b=1' },
      { text: ', ou ' },
      { text: 'suporte@exemplo.com', href: 'mailto:suporte@exemplo.com' },
      { text: '.' },
    ]);
  });

  it('does not take file names or unsafe schemes for links', () => {
    expect(links('abra o leiame.md e rode script.sh')).toEqual([]);
    // eslint-disable-next-line no-script-url
    expect(links('javascript:alert(1) data:text/html,oi')).toEqual([]);
  });
});
