import { compose, type ComposeLink, type RenderedEmail } from './common.js';

/**
 * Builder de correos: se agregan las partes en orden (párrafos y enlaces) y `build()` arma las dos
 * representaciones, texto plano y HTML. El escape de HTML y el aviso académico los pone siempre `compose`.
 */
export class EmailBuilder {
  private readonly parrafos: string[] = [];
  private enlacePrincipal: ComposeLink | null = null;
  private readonly extras: ComposeLink[] = [];

  constructor(private readonly asunto: string) {}

  parrafo(texto: string): this {
    this.parrafos.push(texto);
    return this;
  }

  enlace(link: ComposeLink): this {
    this.enlacePrincipal = link;
    return this;
  }

  enlaceExtra(labelOrLink: ComposeLink, url?: string): this {
    if (typeof labelOrLink === 'string' && url !== undefined) {
      this.extras.push({ label: labelOrLink, url });
    } else {
      this.extras.push(labelOrLink);
    }
    return this;
  }

  build(): RenderedEmail {
    return compose(this.asunto, this.parrafos, this.enlacePrincipal, this.extras);
  }
}

export const unCorreo = (asunto: string): EmailBuilder => new EmailBuilder(asunto);
