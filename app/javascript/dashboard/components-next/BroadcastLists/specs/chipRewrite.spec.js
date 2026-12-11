import { CHIP_REWRITE_OPERATIONS, lostVariables } from '../chipRewrite';

describe('lostVariables', () => {
  it('returns nothing when every variable is kept', () => {
    expect(
      lostVariables(
        'bom dia {{nome}}, a {{empresa}} esta sem internet',
        'Bom dia, {{nome}}. A {{empresa}} está sem internet.'
      )
    ).toEqual([]);
  });

  it('accepts spaces inside the braces', () => {
    expect(lostVariables('oi {{nome}}', 'Olá, {{ nome }}!')).toEqual([]);
  });

  it('lists a variable the rewrite dropped', () => {
    expect(
      lostVariables('bom dia {{nome}}, tudo bem?', 'Bom dia, tudo bem?')
    ).toEqual(['{{nome}}']);
  });

  it('lists a variable the rewrite translated or renamed', () => {
    expect(lostVariables('oi {{empresa}}', 'Olá, {{company}}')).toEqual([
      '{{empresa}}',
    ]);
  });

  it('counts repeated variables', () => {
    expect(lostVariables('{{nome}}, oi {{nome}}', 'Olá, {{nome}}!')).toEqual([
      '{{nome}}',
    ]);
  });

  it('works on text without variables', () => {
    expect(lostVariables('bom dia', 'Bom dia!')).toEqual([]);
  });
});

describe('CHIP_REWRITE_OPERATIONS', () => {
  it('only offers operations that need no conversation', () => {
    expect(CHIP_REWRITE_OPERATIONS).not.toContain('improve');
    expect(CHIP_REWRITE_OPERATIONS[0]).toBe('fix_spelling_grammar');
  });
});
