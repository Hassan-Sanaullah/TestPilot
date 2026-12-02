/**
 * M2 (generation half): ask the AI for the next action.
 *
 * Think of this class as the running CONVERSATION with the AI for one test run.
 * We keep a list of chat messages (system prompt, what the page looks like, what
 * the AI replied, whether it was accepted). Each time we need the next move we
 * add the latest page description and call `next()`, which returns one action.
 *
 * The checking of that action is NOT done here — it is done by
 * engine/validator.ts. This file only asks; the validator decides.
 *
 * One trick worth knowing: we blank out old page descriptions ("observations")
 * so the conversation does not grow forever. The element numbers in an old
 * observation are stale anyway, so keeping them would only confuse the AI and
 * cost more.
 */
import type { LLMRouter } from './router'
import { parseJsonObject } from './router'
import { GENERATOR_SYSTEM } from './prompts'
import type { ChatMessage } from './provider'

export interface GeneratedStep {
  raw: unknown
  usage: { prompt: number; completion: number }
  cached: boolean
  provider: string
  /** which model answered, recorded on the run for the cost estimate */
  model: string
}

export class StepGenerator {
  // The whole conversation with the AI so far, as a list of chat messages.
  private messages: ChatMessage[]
  // Remembers WHERE in `messages` each page-description sits, so we can blank
  // out the old ones later (see `trim`).
  private observationIdx: number[] = []

  constructor(
    private readonly llm: LLMRouter,
    instruction: string,
    opts: { baseUrl: string; testUser?: string | null; hasPassword?: boolean; loggedIn?: boolean; startUrl?: string; testData?: string },
  ) {
    // The password is NEVER included. The model types the literal
    // "{{test_password}}" and the executor substitutes it in the browser.
    const account = opts.testUser
      ? `\nTest account (use only if the instruction requires logging in): username/email "${opts.testUser}"` +
        (opts.hasPassword ? `, password: type the literal text "{{test_password}}" — it is substituted for you.` : ' (no password stored).')
      : ''
    const session = opts.loggedIn ? '\nA saved login session is loaded, so you may already be signed in — check before logging in again.' : ''
    // Saying where the browser already is stops the model spending its first
    // actions navigating to a page it is looking at.
    const start = opts.startUrl && opts.startUrl !== opts.baseUrl ? `\nThe browser is already open on ${opts.startUrl}, which is the page this test is about.` : ''
    const data = opts.testData ? `\nTest data you may use (type the placeholder, it is substituted for you): ${opts.testData}` : ''
    this.messages = [
      { role: 'system', content: GENERATOR_SYSTEM },
      { role: 'user', content: `Application under test: ${opts.baseUrl}${account}${session}${start}${data}\n\nTEST INSTRUCTION:\n${instruction}` },
    ]
  }

  addObservation(text: string): void {
    this.observationIdx.push(this.messages.length)
    this.messages.push({ role: 'user', content: `OBSERVATION:\n${text}` })
    this.trim()
  }

  addProposal(rawText: string): void {
    this.messages.push({ role: 'assistant', content: rawText })
  }

  addRejection(reason: string): void {
    this.messages.push({
      role: 'user',
      content: `Your last action could not be used: ${reason}\nReply with a corrected JSON object, using only supported actions and element numbers from the current observation.`,
    })
  }

  addResult(text: string): void {
    this.messages.push({ role: 'user', content: `RESULT: ${text}` })
  }

  addNote(text: string): void {
    this.messages.push({ role: 'user', content: `[note] ${text}` })
  }

  /**
   * Keep only the last N observations verbatim.
   *
   * Two rather than three: a reply may now plan several actions, so each
   * observation covers more of the test and older ones are correspondingly
   * less useful — while the element indices in them are stale either way.
   */
  private trim(keep = 2): void {
    for (const i of this.observationIdx.slice(0, -keep)) {
      if (this.messages[i]?.content.startsWith('OBSERVATION:')) {
        this.messages[i] = { role: 'user', content: '[older observation omitted]' }
      }
    }
  }

  /** Ask the AI for its next action and return it (still unchecked). */
  async next(): Promise<GeneratedStep> {
    // Send the whole conversation and ask for a JSON reply. temperature 0.1
    // keeps it nearly deterministic. maxTokens 1500: Gemini counts its own
    // "thinking" against this limit, and too small a cap comes back empty and
    // wastes a whole round trip.
    const res = await this.llm.step({ messages: this.messages, json: true, temperature: 0.1, maxTokens: 1500 })
    // Record what the AI said, so the next turn has the full history.
    this.addProposal(res.content)
    let raw: unknown
    try {
      raw = parseJsonObject(res.content)
    } catch (e) {
      raw = { __parseError: (e as Error).message, text: res.content.slice(0, 200) }
    }
    return { raw, usage: res.usage, cached: Boolean(res.cached), provider: res.provider, model: `${res.provider}/${res.model}` }
  }

  get history(): readonly ChatMessage[] {
    return this.messages
  }
}
