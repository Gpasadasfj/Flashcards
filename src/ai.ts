import Anthropic from '@anthropic-ai/sdk'
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema'
import type { CardKind, DeckType } from './db'
import { normalizeTestCard, type TestProposal } from './testcards'
import type { ModelId } from './settings'

export interface GeneratedCard {
  front: string
  back: string
  /** Solo en las de test. */
  options?: string[]
  correct?: number
  explanation?: string
}

export interface GenerateOptions {
  apiKey: string
  model: ModelId
  text: string
  type: DeckType
  /** null = que Claude decida cuántas. */
  count: number | null
  hint: string
  deckName: string
  existingFronts: string[]
  /** Normal (anverso/reverso) o test (pregunta con 4 respuestas). */
  format?: CardKind
}

const TEST_SCHEMA = {
  type: 'object',
  properties: {
    cards: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          question: { type: 'string' },
          options: { type: 'array', items: { type: 'string' } },
          correct: { type: 'integer' },
          explanation: { type: 'string' },
        },
        required: ['question', 'options', 'correct', 'explanation'],
        additionalProperties: false,
      },
    },
  },
  required: ['cards'],
  additionalProperties: false,
} as const

const TEST_RULES =
  'Son preguntas tipo test. Cada una tiene exactamente 4 respuestas en «options» y solo una es correcta; «correct» es su posición (0 a 3). ' +
  'Las 3 incorrectas deben ser plausibles: del mismo tipo, estilo y longitud parecida que la correcta, basadas en confusiones habituales. ' +
  'No uses «todas las anteriores», «ninguna de las anteriores» ni respuestas absurdas, y no repitas respuestas. ' +
  'Reparte la posición de la correcta entre 0 y 3. ' +
  'En «explanation», en una o dos frases, explica por qué la correcta lo es y, si ayuda, por qué la trampa más tentadora no lo es.'

const TEST_TYPE_RULES: Record<DeckType, string> = {
  vocab: 'El tema es vocabulario: pregunta por el significado de palabras o expresiones del texto («¿Qué significa «to come up with»?») o por la palabra que encaja en una frase. Las respuestas, en español si son traducciones.',
  qa: 'Pregunta por los conceptos, definiciones, fechas y relaciones importantes del texto. Una sola idea por pregunta.',
  code: 'El tema es programación: mezcla «¿Qué muestra este código?», «¿Dónde está el error?» y preguntas de concepto. Pon el código de la pregunta en bloques Markdown con triple acento grave y el lenguaje (como mucho 12 líneas), y usa `código en línea` en las respuestas cuando sean código.',
}

const SCHEMA = {
  type: 'object',
  properties: {
    cards: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          front: { type: 'string' },
          back: { type: 'string' },
        },
        required: ['front', 'back'],
        additionalProperties: false,
      },
    },
  },
  required: ['cards'],
  additionalProperties: false,
} as const

const TYPE_RULES: Record<DeckType, string> = {
  vocab:
    'Son tarjetas de vocabulario. En el anverso va la palabra o expresión en el idioma que se estudia (con «to» delante si es un verbo inglés). ' +
    'En el reverso, la traducción al español (varias acepciones separadas por comas si hace falta) y, en una línea aparte, una frase de ejemplo corta en el idioma original. ' +
    'Elige las palabras y expresiones más útiles o difíciles del texto, no las básicas.',
  qa:
    'Son tarjetas de pregunta y respuesta para estudiar. Cada anverso es una pregunta concreta que se pueda responder de memoria; ' +
    'cada reverso, una respuesta breve y precisa (una o dos frases). Una sola idea por tarjeta. Cubre los conceptos, definiciones, fechas y relaciones importantes del texto.',
  code:
    'Son tarjetas de programación. Mezcla tipos: «¿Qué muestra este código?», «¿Dónde está el error?», «Completa el código» y preguntas de concepto. ' +
    'Pon el código en bloques Markdown con triple acento grave y el lenguaje (```js … ```), cortos (como mucho 12 líneas). ' +
    'En el reverso, la respuesta exacta (el resultado o el código corregido en un bloque) y una explicación de una o dos frases. Usa `código en línea` para nombres de funciones o variables.',
}

function buildPrompt(o: GenerateOptions): { system: string; user: string } {
  const count = o.count ? `Crea exactamente ${o.count} tarjetas.` : 'Decide tú cuántas tarjetas crear según la cantidad de información útil: entre 5 y 30.'
  const existing = o.existingFronts.length
    ? `\n\nEl mazo ya tiene estas tarjetas; no las repitas:\n${o.existingFronts.slice(0, 200).map((f) => `- ${f.slice(0, 120)}`).join('\n')}`
    : ''
  const system =
    'Creas flashcards para una app de repetición espaciada. Escribe en español salvo el contenido que deba ir en otro idioma (palabras que se estudian, código). ' +
    'Las tarjetas deben poder estudiarse por separado, sin depender del texto original. No inventes datos que no estén en el texto o que no sean conocimiento establecido.\n\n' +
    (o.format === 'test' ? `${TEST_RULES}\n\n${TEST_TYPE_RULES[o.type]}` : TYPE_RULES[o.type])
  const user =
    `Mazo: «${o.deckName}».\n${count}${o.hint.trim() ? `\nIndicaciones del usuario: ${o.hint.trim()}` : ''}${existing}\n\n` +
    `Este es el texto del que debes sacar las tarjetas:\n<texto>\n${o.text}\n</texto>`
  return { system, user }
}

function client(apiKey: string) {
  // La clave es del propio usuario y solo vive en su dispositivo: la app no tiene servidor.
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 })
}

export async function generateCards(o: GenerateOptions): Promise<GeneratedCard[]> {
  if (o.format === 'test') return generateTestCards(o)
  const { system, user } = buildPrompt(o)
  const base = {
    model: o.model,
    max_tokens: 64000,
    system,
    messages: [{ role: 'user' as const, content: user }],
    output_config: { format: jsonSchemaOutputFormat(SCHEMA) },
  }
  try {
    const c = client(o.apiKey)
    // Opus y Sonnet admiten reintentar en otro modelo si rechazan la petición; Haiku no.
    // En streaming: con 50 o 100 tarjetas la respuesta es larga y así no se corta por tiempo.
    const res =
      o.model === 'claude-haiku-5-5'
        ? await c.messages.stream(base).finalMessage()
        : await c.beta.messages.stream({ ...base, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }).finalMessage()
    if (res.stop_reason === 'refusal') throw new Error('Claude no ha querido generar tarjetas con este texto. Prueba con otro texto.')
    if (res.stop_reason === 'max_tokens') throw new Error('El texto es demasiado largo para generarlo de una vez. Prueba con un trozo más corto.')
    const cards = res.parsed_output?.cards
    if (!cards) throw new Error('La respuesta de Claude no tenía el formato esperado. Vuelve a intentarlo.')
    return cards.map((c) => ({ front: c.front.trim(), back: c.back.trim() })).filter((c) => c.front && c.back)
  } catch (e) {
    throw friendlyError(e)
  }
}

async function generateTestCards(o: GenerateOptions): Promise<TestProposal[]> {
  const { system, user } = buildPrompt(o)
  const base = {
    model: o.model,
    max_tokens: 64000,
    system,
    messages: [{ role: 'user' as const, content: user }],
    output_config: { format: jsonSchemaOutputFormat(TEST_SCHEMA) },
  }
  try {
    const c = client(o.apiKey)
    // En streaming: con 50 o 100 tarjetas la respuesta es larga y así no se corta por tiempo.
    const res =
      o.model === 'claude-haiku-5-5'
        ? await c.messages.stream(base).finalMessage()
        : await c.beta.messages.stream({ ...base, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }).finalMessage()
    if (res.stop_reason === 'refusal') throw new Error('Claude no ha querido generar tarjetas con este texto. Prueba con otro texto.')
    if (res.stop_reason === 'max_tokens') throw new Error('El texto es demasiado largo para generarlo de una vez. Prueba con un trozo más corto.')
    const cards = res.parsed_output?.cards
    if (!cards) throw new Error('La respuesta de Claude no tenía el formato esperado. Vuelve a intentarlo.')
    // Se descartan las que no tengan exactamente 4 respuestas distintas y una correcta válida.
    return cards.map((c) => normalizeTestCard({ ...c, options: [...c.options] })).filter((c): c is TestProposal => c !== null)
  } catch (e) {
    throw friendlyError(e)
  }
}

/** Comprueba la clave sin gastar crédito (consulta la información del modelo). */
export async function testApiKey(apiKey: string, model: ModelId): Promise<void> {
  try {
    await client(apiKey).models.retrieve(model)
  } catch (e) {
    throw friendlyError(e)
  }
}

function friendlyError(e: unknown): Error {
  if (e instanceof Anthropic.AuthenticationError) return new Error('La clave no es válida. Revísala en Ajustes → Clave de Claude.')
  if (e instanceof Anthropic.PermissionDeniedError) return new Error('Tu clave no tiene permiso para usar este modelo.')
  if (e instanceof Anthropic.RateLimitError) return new Error('Demasiadas peticiones seguidas. Espera un minuto y vuelve a intentarlo.')
  if (e instanceof Anthropic.APIConnectionError) return new Error('No hay conexión a internet. La generación con IA necesita conexión.')
  if (e instanceof Anthropic.APIError) {
    if (/credit balance/i.test(e.message)) return new Error('No te queda crédito en la API. Recarga en platform.claude.com.')
    if (e.status === 529 || (e.status ?? 0) >= 500) return new Error('El servicio de Claude está saturado ahora mismo. Inténtalo en unos minutos.')
    return new Error(`Error de la API de Claude: ${e.message}`)
  }
  return e instanceof Error ? e : new Error('Error desconocido')
}

export interface CardContext {
  deckName: string
  type: DeckType
  front: string
  back: string
  /** Tarjeta tipo test: opciones, índice de la correcta y explicación. */
  options?: string[]
  correct?: number
  explanation?: string
  /** Si el usuario aún no ha visto la respuesta, Claude no debe destriparla. */
  revealed: boolean
}

function cardXml(c: CardContext): string {
  if (c.options?.length) {
    const opts = c.options.map((o, i) => `<opcion${i === c.correct ? ' correcta="si"' : ''}>${o}</opcion>`).join('\n')
    const why = c.explanation ? `\n<explicacion>\n${c.explanation}\n</explicacion>` : ''
    return `<tarjeta mazo="${c.deckName}" tipo="test">\n<pregunta>\n${c.front}\n</pregunta>\n${opts}${why}\n</tarjeta>`
  }
  return `<tarjeta mazo="${c.deckName}" tipo="${c.type}">\n<anverso>\n${c.front}\n</anverso>\n<reverso>\n${c.back}\n</reverso>\n</tarjeta>`
}

export type ChatHistory = Anthropic.MessageParam[]

function chatSystem(c: CardContext): string {
  const spoiler = c.revealed
    ? ''
    : '\n\nIMPORTANTE: el usuario todavía no ha visto la respuesta de la tarjeta. No la reveles ni la parafrasees (si es de tipo test, no digas qué opción es la correcta ni descartes opciones); ayuda con pistas, preguntas guía o contexto. Solo dásela si te la pide expresamente.'
  return (
    'Eres un tutor dentro de una app de flashcards. El usuario está repasando la tarjeta de abajo y te hace preguntas sobre ella. ' +
    'Responde en español, de forma breve y clara (normalmente 2-6 frases), como en un chat de móvil. ' +
    'No uses Markdown (ni negritas, ni títulos, ni listas con asteriscos); para código usa bloques con triple acento grave y `código en línea`. ' +
    'Si la tarjeta tiene un error, dilo.' +
    spoiler +
    `\n\n${cardXml(c)}`
  )
}

/**
 * Envía la conversación y va llamando a onText con el texto acumulado.
 * Devuelve el historial con la respuesta de Claude añadida tal cual (para la siguiente pregunta).
 */
export async function chatAboutCard(
  o: { apiKey: string; model: ModelId; card: CardContext; history: ChatHistory; signal?: AbortSignal },
  onText: (text: string) => void,
): Promise<ChatHistory> {
  const base = {
    model: o.model,
    max_tokens: 4000,
    system: chatSystem(o.card),
    messages: o.history,
    // Para un chat corto basta con poco razonamiento: responde antes y gasta menos.
    output_config: { effort: 'low' as const },
  }
  try {
    const c = client(o.apiKey)
    const stream =
      o.model === 'claude-haiku-5-5'
        ? c.messages.stream(base, { signal: o.signal })
        : c.beta.messages.stream(
            { ...base, messages: base.messages as Anthropic.Beta.BetaMessageParam[], betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' },
            { signal: o.signal },
          )
    let text = ''
    for await (const ev of stream) {
      if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') {
        text += ev.delta.text
        onText(text)
      }
    }
    const msg = await stream.finalMessage()
    if (msg.stop_reason === 'refusal') throw new Error('Claude no ha querido responder a esto. Prueba a preguntarlo de otra forma.')
    return [...o.history, { role: 'assistant', content: msg.content as Anthropic.ContentBlockParam[] }]
  } catch (e) {
    throw friendlyError(e)
  }
}
