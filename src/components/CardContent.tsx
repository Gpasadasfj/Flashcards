import { Fragment, type ReactNode } from 'react'

/**
 * Muestra el texto de una tarjeta. Admite bloques de código entre ``` y código en línea entre `.
 * Todo se pinta como texto de React (nunca como HTML), así que el contenido no puede inyectar nada.
 */
export function CardContent({ text, className }: { text: string; className?: string }) {
  const parts = splitBlocks(text)
  return (
    <div className={`content ${className ?? ''}`}>
      {parts.map((p, i) =>
        p.kind === 'code' ? (
          <pre key={i} className="code"><code>{highlight(p.text)}</code></pre>
        ) : (
          <p key={i}>{inline(p.text)}</p>
        ),
      )}
    </div>
  )
}

type Part = { kind: 'text' | 'code'; text: string }

export function splitBlocks(text: string): Part[] {
  const out: Part[] = []
  const re = /```[^\n]*\n?([\s\S]*?)(?:```|$)/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const before = text.slice(last, m.index).replace(/^\n+|\n+$/g, '')
    if (before) out.push({ kind: 'text', text: before })
    out.push({ kind: 'code', text: m[1].replace(/\n$/, '') })
    last = re.lastIndex
    if (m[0].length === 0) re.lastIndex++
  }
  const rest = text.slice(last).replace(/^\n+|\n+$/g, '')
  if (rest) out.push({ kind: 'text', text: rest })
  return out
}

function inline(text: string): ReactNode {
  const segs = text.split(/(`[^`\n]+`)/g)
  return segs.map((s, i) =>
    s.startsWith('`') && s.endsWith('`') && s.length > 2 ? (
      <code key={i} className="inline-code">{s.slice(1, -1)}</code>
    ) : (
      <Fragment key={i}>{s}</Fragment>
    ),
  )
}

const KEYWORDS = new Set(
  (
    'abstract and as async await break case catch class const continue def default del delete do elif else enum export extends ' +
    'false final finally fn for from func function go if impl implements import in instanceof interface is lambda let match mod ' +
    'module mut new nil None not null or package pass private protected pub public raise return self static struct super switch ' +
    'this throw throws trait True true try type typeof undefined use val var void where while with yield int float double bool ' +
    'boolean char string String long short byte print println echo'
  ).split(' '),
)

const TOKEN = /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)/g

/** Resaltado sencillo válido para la mayoría de lenguajes: comentarios, cadenas, números y palabras clave. */
export function highlight(code: string): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  let m: RegExpExecArray | null
  let k = 0
  TOKEN.lastIndex = 0
  while ((m = TOKEN.exec(code))) {
    if (m.index > last) out.push(code.slice(last, m.index))
    const [tok, com, str, num, word] = m
    if (com) out.push(<span key={k++} className="tok-com">{tok}</span>)
    else if (str) out.push(<span key={k++} className="tok-str">{tok}</span>)
    else if (num) out.push(<span key={k++} className="tok-num">{tok}</span>)
    else if (word && KEYWORDS.has(word)) out.push(<span key={k++} className="tok-kw">{tok}</span>)
    else out.push(tok)
    last = m.index + tok.length
  }
  if (last < code.length) out.push(code.slice(last))
  return out
}

/** Versión en una línea para listas: quita las marcas de código. */
export function plainPreview(text: string): string {
  return text.replace(/```[^\n]*\n?/g, '').replace(/`/g, '').replace(/\s+/g, ' ').trim()
}
