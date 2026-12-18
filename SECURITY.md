# Política de seguridad

Este es un sitio estático de fans, sin servidor propio, sin cuentas de usuario y sin datos personales. Igual nos tomamos en serio cualquier problema.

## Cómo reportar un problema
- Usá **"Report a vulnerability"** en la pestaña **Security** de este repositorio (reporte privado de GitHub). Si no está habilitado, abrí un issue **sin detalles explotables** pidiendo un canal privado.
- Incluí: qué encontraste, cómo reproducirlo, qué impacto tiene y, si podés, una propuesta de arreglo.
- No publiques el detalle hasta que esté corregido. Respondemos en cuanto podamos; es un proyecto hecho por gusto, sin plazos garantizados.

## Qué entra en el alcance
- El sitio publicado: `index.html`, `assets/` y `data/data.json`. Por ejemplo, inyección de HTML o scripts, evasión de la política CSP, enlaces a dominios fuera de la lista permitida, o un `data.json` malicioso que el validador no frene.
- El validador (`scripts/validate.mjs`) y sus reglas.
- Los workflows de GitHub Actions (`.github/workflows/`): permisos excesivos, acciones sin fijar por SHA, formas de desplegar sin pasar la validación.
- Las reglas del actualizador automático (`CLAUDE.md`), incluidas formas de inyección de instrucciones a través de contenido web.

## Qué queda fuera
- La infraestructura de GitHub Pages y GitHub Actions en sí (reportalo a GitHub).
- La falta de headers HTTP propios (`X-Frame-Options`, `frame-ancestors`, etc.): GitHub Pages no los permite. Es una limitación conocida y documentada en `docs/auditoria.md`.
- La exactitud de las cifras de taquilla: no es un problema de seguridad. Si un dato está mal, abrí un issue común citando la fuente.
- Ataques de denegación de servicio, ingeniería social o hallazgos de escáneres automáticos sin una prueba concreta.
