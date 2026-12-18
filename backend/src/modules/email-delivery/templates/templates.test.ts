import { describe, expect, it } from 'vitest';
import { EMAIL_KINDS, actionLink, renderTemplate, type EmailKind } from './index.js';
import { ACADEMIC_DISCLAIMER, INTENT_NOTICE, compose } from './common.js';

const TOKEN = 'tok_canario_abcdefghijklmnop0123456789';
const LINK = `https://app.example.test/invitaciones#${TOKEN}`;

const SAMPLES: { readonly [K in EmailKind]: Parameters<typeof renderTemplate<K>>[1] } = {
  invitacion: { hospitalName: 'Hospital Demo Uno', sitePublicName: 'Sede Central Uno', publicAddress: 'Av. Alfonso Ugarte 825, Cercado de Lima', deadline: '14 oct 2026, 07:00 · Lima, UTC−5', link: LINK, rejectLink: `https://app.example.test/invitaciones#${TOKEN}rechazo` },
  verificacion_email: { link: LINK },
  alta_asistida: { hospitalName: 'Hospital Demo Uno', link: LINK },
  cambio_email: { link: LINK },
  recuperacion: { link: LINK },
  invitacion_admin: { hospitalName: 'Hospital Demo Uno', link: LINK },
};

describe('plantillas de correo', () => {
  it.each(EMAIL_KINDS)('%s: devuelve asunto, texto y html con el enlace en el cuerpo y nunca en el asunto', (kind) => {
    const email = renderTemplate(kind, SAMPLES[kind] as never);

    expect(email.subject.length).toBeGreaterThan(0);
    expect(email.text).toContain(LINK);
    expect(email.html).toContain(LINK);
    expect(email.subject).not.toContain(TOKEN);
    expect(email.subject).not.toMatch(/https?:|#/);
  });

  it.each(EMAIL_KINDS)('%s: incluye el disclaimer académico y no contiene datos prohibidos', (kind) => {
    const email = renderTemplate(kind, SAMPLES[kind] as never);
    const all = `${email.subject}\n${email.text}\n${email.html}`;

    expect(email.text).toContain(ACADEMIC_DISCLAIMER);
    expect(all).not.toMatch(/\b(O|A|B|AB)[+-]\b|O_NEG|AB_POS|grupo sangu|tipo de sangre/i);
    expect(all).not.toMatch(/latitud|longitud|-12\.\d|kil[oó]metro|distancia|paciente|cirug|transfusi[oó]n segura|reconocimiento/i);
  });

  it('la invitación aclara que confirmar es una intención y solo menciona hospital, sede, dirección pública y plazo', () => {
    const email = renderTemplate('invitacion', SAMPLES.invitacion);

    expect(email.text).toContain(INTENT_NOTICE);
    expect(email.html).toContain(INTENT_NOTICE);
    expect(email.text).toContain('no es una cita médica ni garantiza una donación');
    expect(email.text).toContain('personal de salud');
    expect(email.text).toContain('evaluará tu aptitud');
    expect(email.text).toContain('en la sede');
    expect(email.text).toContain('Hospital Demo Uno');
    expect(email.text).toContain('Sede Central Uno');
    expect(email.text).toContain('Sede: Sede Central Uno — Av. Alfonso Ugarte 825, Cercado de Lima');
    expect(email.html).toContain('<p>Sede: Sede Central Uno — Av. Alfonso Ugarte 825, Cercado de Lima</p>');
    expect(email.text).toContain('14 oct 2026, 07:00 · Lima, UTC−5');
  });

  it('la invitación lleva botones accionables por opción con token en el fragmento', () => {
    const rejectLink = `https://app.example.test/invitaciones#${TOKEN}rechazo`;
    const email = renderTemplate('invitacion', SAMPLES.invitacion);

    expect(email.text).toContain(`Sí, quiero asistir: ${LINK}`);
    expect(email.text).toContain(`No podré asistir: ${rejectLink}`);
    expect(email.text).not.toContain('abre este otro enlace');
    const anchors = email.html.match(/<a\b[^>]*href="[^"]*"[^>]*>[\s\S]*?<\/a>/g) ?? [];
    expect(anchors).toHaveLength(2);
    expect(anchors[0]).toContain(`href="${LINK}"`);
    expect(anchors[0]).toContain('style="');
    expect(anchors[0]).toContain('display:inline-block');
    expect(anchors[0]).toContain('>Sí, quiero asistir</a>');
    expect(anchors[1]).toContain(`href="${rejectLink}"`);
    expect(anchors[1]).toContain('style="');
    expect(anchors[1]).toContain('display:inline-block');
    expect(anchors[1]).toContain('>No podré asistir</a>');
    expect(email.html).not.toContain(`>${LINK}</a>`);
    expect(email.html).not.toContain(`>${rejectLink}</a>`);
  });

  it('escapa el HTML de los datos (hospital, sede, dirección y etiquetas de enlaces/botones) para evitar inyección', () => {
    const email = renderTemplate('invitacion', {
      ...SAMPLES.invitacion,
      hospitalName: '<script>alert(1)</script>',
      sitePublicName: 'A & "B"',
      publicAddress: 'Av. <svg onload=alert(1)> & "C"',
    });

    expect(email.html).not.toContain('<script>');
    expect(email.html).not.toContain('<svg');
    expect(email.html).toContain('&lt;script&gt;');
    expect(email.html).toContain('A &amp; &quot;B&quot;');
    expect(email.html).toContain('Av. &lt;svg onload=alert(1)&gt; &amp; &quot;C&quot;');

    const composed = compose(
      'Prueba',
      ['Cuerpo'],
      { url: 'https://app.example.test/x?a=1&b="2"', label: '<img src=x onerror=1> & "btn"', button: true },
      [
        { url: 'https://app.example.test/y#tok', label: '<b>extra</b>', button: true },
        { url: 'https://app.example.test/z#tok', label: 'Enlace <normal>' },
      ],
    );

    expect(composed.html).not.toContain('<img ');
    expect(composed.html).not.toContain('<b>');
    expect(composed.html).not.toContain('<normal>');
    expect(composed.html).toContain('href="https://app.example.test/x?a=1&amp;b=&quot;2&quot;"');
    expect(composed.html).toContain('>&lt;img src=x onerror=1&gt; &amp; &quot;btn&quot;</a>');
    expect(composed.html).toContain('>&lt;b&gt;extra&lt;/b&gt;</a>');
    expect(composed.html).toContain('<p><a href="https://app.example.test/z#tok">Enlace &lt;normal&gt;</a></p>');
    expect(composed.text).toContain('<img src=x onerror=1> & "btn": https://app.example.test/x?a=1&b="2"');
    expect(composed.text).toContain('<b>extra</b>: https://app.example.test/y#tok');
    expect(composed.text).toContain('Enlace <normal>: https://app.example.test/z#tok');
  });

  it('compose mantiene la URL sin prefijo en texto cuando es string o cuando label coincide con url', () => {
    const asString = compose('Asunto', ['Hola'], LINK, ['https://app.example.test/extra#1']);
    const sameLabel = compose('Asunto', ['Hola'], { url: LINK, label: LINK, button: true }, [{ url: 'https://app.example.test/extra#1', label: 'https://app.example.test/extra#1' }]);

    expect(asString.text).toContain(`\n\n${LINK}\n\nhttps://app.example.test/extra#1\n\n`);
    expect(asString.html).toContain(`<p><a href="${LINK}">${LINK}</a></p>`);
    expect(asString.html).toContain('<p><a href="https://app.example.test/extra#1">https://app.example.test/extra#1</a></p>');
    expect(sameLabel.text).toContain(`\n\n${LINK}\n\nhttps://app.example.test/extra#1\n\n`);
    expect(sameLabel.text).not.toContain(`${LINK}: ${LINK}`);
    expect(sameLabel.html).toContain('style="');
  });

  it('las salidas están congeladas y no dependen del reloj (misma entrada, misma salida)', () => {
    const a = renderTemplate('recuperacion', SAMPLES.recuperacion);
    const b = renderTemplate('recuperacion', SAMPLES.recuperacion);

    expect(Object.isFrozen(a)).toBe(true);
    expect(a).toEqual(b);
  });

  it('recuperacion mantiene el copy de restablecimiento cuando intent es recovery o está ausente', () => {
    const byDefault = renderTemplate('recuperacion', { link: LINK });
    const explicit = renderTemplate('recuperacion', { link: LINK, intent: 'recovery' });

    expect(byDefault).toEqual(explicit);
    expect(explicit.subject).toBe('Restablece tu contraseña');
    expect(explicit.subject).not.toContain(TOKEN);
    expect(explicit.text).toContain('Recibimos una solicitud para restablecer tu contraseña.');
    expect(explicit.text).toContain('Si no fuiste tú, ignora este mensaje.');
    expect(explicit.text).toContain(LINK);
    expect(explicit.text).toContain(ACADEMIC_DISCLAIMER);
    expect(explicit.html).toContain(`<p><a href="${LINK}">${LINK}</a></p>`);
  });

  it('recuperacion con intent password_setup usa asunto y copy de activación tras registro', () => {
    const email = renderTemplate('recuperacion', { link: LINK, intent: 'password_setup' });
    const all = `${email.subject}\n${email.text}\n${email.html}`;

    expect(Object.isFrozen(email)).toBe(true);
    expect(email.subject).toBe('Crea tu contraseña para activar tu cuenta');
    expect(email.subject).not.toContain(TOKEN);
    expect(email.subject).not.toMatch(/https?:|#/);
    expect(email.text).toContain('Tu correo quedó verificado.');
    expect(email.text).toContain('crear tu contraseña');
    expect(email.text).toContain('completar tu perfil');
    expect(email.text).toContain(LINK);
    expect(email.text).toContain(ACADEMIC_DISCLAIMER);
    expect(email.html).toContain(`<p><a href="${LINK}">${LINK}</a></p>`);
    expect(all).not.toMatch(/restablec|si no fuiste t[uú]|ignora/i);
    expect(all).not.toMatch(/\b(O|A|B|AB)[+-]\b|O_NEG|AB_POS|grupo sangu|tipo de sangre/i);
    expect(all).not.toMatch(/latitud|longitud|-12\.\d|kil[oó]metro|distancia|paciente|cirug|transfusi[oó]n segura|reconocimiento/i);
  });

  it('recuperacion rechaza una intención desconocida', () => {
    expect(() => renderTemplate('recuperacion', { link: LINK, intent: 'otro' as never })).toThrow(RangeError);
  });
});

describe('actionLink', () => {
  it('pone el token en el fragmento, no en la ruta ni en la query', () => {
    const link = actionLink('https://app.example.test/', '/invitaciones', TOKEN);

    expect(link).toBe(`https://app.example.test/invitaciones#${TOKEN}`);
    expect(new URL(link).search).toBe('');
    expect(new URL(link).pathname).toBe('/invitaciones');
  });

  it.each([['corto'], ['con espacios y símbolos <>'], ['a'.repeat(300)]])('rechaza un token inválido (%s)', (token) => {
    expect(() => actionLink('https://app.example.test', '/invitaciones', token)).toThrow(RangeError);
  });

  it('rechaza una ruta fuera de la lista', () => {
    expect(() => actionLink('https://app.example.test', '/admin' as never, TOKEN)).toThrow(RangeError);
  });
});
