import { describe, expect, it } from 'vitest';
import { ACADEMIC_DISCLAIMER, compose } from './common.js';
import { unCorreo } from './email-builder.js';

const LINK = 'https://app.example.test/invitaciones#tok_canario_abcdefghijklmnop0123456789';

describe('EmailBuilder', () => {
  it('con enlace principal da lo mismo que compose', () => {
    const built = unCorreo('Asunto').parrafo('Uno').parrafo('Dos').enlace(LINK).build();

    expect(built).toEqual(compose('Asunto', ['Uno', 'Dos'], LINK));
  });

  it('sin enlace principal da lo mismo que compose con null', () => {
    const built = unCorreo('Asunto').parrafo('Solo texto').build();

    expect(built).toEqual(compose('Asunto', ['Solo texto'], null));
  });

  it('con enlaces extra los agrega en orden después del principal', () => {
    const built = unCorreo('Asunto').parrafo('P').enlace(LINK).enlaceExtra('Otro:', `${LINK}b`).build();

    expect(built).toEqual(compose('Asunto', ['P'], LINK, [{ label: 'Otro:', url: `${LINK}b` }]));
  });

  it('escapa el HTML y agrega siempre el aviso académico', () => {
    const built = unCorreo('Asunto').parrafo('<b>Hospital & "Uno"</b>').build();

    expect(built.html).toContain('&lt;b&gt;Hospital &amp; &quot;Uno&quot;&lt;/b&gt;');
    expect(built.html).not.toContain('<b>');
    expect(built.text).toContain(ACADEMIC_DISCLAIMER);
  });

  it('cada builder es independiente', () => {
    const a = unCorreo('A').parrafo('solo de A');
    const b = unCorreo('B').parrafo('solo de B');

    expect(a.build().text).not.toContain('solo de B');
    expect(b.build().text).not.toContain('solo de A');
  });
});
