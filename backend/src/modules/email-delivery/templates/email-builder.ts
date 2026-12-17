import { compose, type RenderedEmail } from './common.js';

/**
 * Builder de correos: se agregan las partes en orden (párrafos y enlaces) y `build()` arma las dos
 * representaciones, texto plano y HTML. El escape de HTML y el aviso académico los pone siempre `compose`.
 */
export class EmailBuilder {
  private readonly parrafos: string[] = [];
  private enlacePrincipal: string | null = null;
  private readonly extras: { label: string; url: string }[] = [];

  constructor(private readonly asunto: string) {}

  parrafo(texto: string): this {
    this.parrafos.push(texto);
    return this;
  }

  enlace(url: string): this {
    this.enlacePrincipal = url;
    return this;
  }

  enlaceExtra(label: string, url: string): this {
    this.extras.push({ label, url });
    return this;
  }

  build(): RenderedEmail {
    return compose(this.asunto, this.parrafos, this.enlacePrincipal, this.extras);
  }
}

export const unCorreo = (asunto: string): EmailBuilder => new EmailBuilder(asunto);
