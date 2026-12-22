import Anthropic from '@anthropic-ai/sdk';
import axios from 'axios';
import dotenv from 'dotenv';
dotenv.config();

// Reads ANTHROPIC_API_KEY from the environment.
const client = new Anthropic();

const MODEL = 'claude-opus-5-5';
const SYSTEM_PROMPT =
  "You are Wee, the friendly AI buddy inside Wee-Chat, a social app for sharing memes and chatting with friends. " +
  'Give concise, warm, casual answers (a little humour is welcome). Help with captions, replies, banter and any general question.';

// Start a fresh conversation once a user's history gets this long
// (counted in messages: one user turn + one assistant turn = 2).
const MAX_HISTORY_MESSAGES = 40;

// One conversation per user (keyed by Clerk userId), so users never see each other's chats.
const histories = new Map();

console.log('=== Claude Configuration ===');
console.log('ANTHROPIC_API_KEY present:', !!process.env.ANTHROPIC_API_KEY);
console.log('Model:', MODEL);
console.log('============================');

async function chatWithClaude(userId, userMessage) {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('❌ ANTHROPIC_API_KEY not found in environment');
    return 'API key is missing. Please add ANTHROPIC_API_KEY to the backend .env file.';
  }
  if (typeof userMessage !== 'string' || !userMessage.trim()) {
    return 'Please type a message.';
  }

  let history = histories.get(userId) || [];
  if (history.length >= MAX_HISTORY_MESSAGES) history = [];

  const messages = [...history, { role: 'user', content: userMessage }];

  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM_PROMPT,
      // Chat replies: low effort keeps answers fast.
      output_config: { effort: 'low' },
      // If Claude declines on policy grounds, the API retries on a fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      messages,
    });

    if (response.stop_reason === 'refusal') {
      console.warn('⚠️ Claude declined:', response.stop_details?.category);
      return "Sorry, I can't help with that one. Try asking something else!";
    }

    const reply = response.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('')
      .trim();

    // Keep the full assistant content (including thinking blocks) so the next turn
    // sends the history back unchanged.
    histories.set(userId, [...messages, { role: 'assistant', content: response.content }]);

    return reply || 'Hmm, I have no answer for that. Try rephrasing?';
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      console.error('❌ Claude: invalid API key');
      return '❌ Invalid API key. Please check ANTHROPIC_API_KEY in the backend .env file.';
    }
    if (err instanceof Anthropic.RateLimitError) {
      console.error('⏳ Claude: rate limited');
      return '⏳ Rate limit exceeded. Please wait and try again!';
    }
    if (err instanceof Anthropic.BadRequestError) {
      console.error('❌ Claude bad request:', err.message);
      histories.delete(userId); // start clean in case the stored history is the problem
      return 'Bad request. Please try a different message.';
    }
    if (err instanceof Anthropic.APIError) {
      console.error(`❌ Claude API error ${err.status}:`, err.message);
      return '🔧 The AI service is having trouble. Try again in a few minutes.';
    }
    console.error('❌ Claude connection error:', err);
    return '❌ Could not reach the AI service. Please try again!';
  }
}

// Shared options for one-shot requests (no chat history).
const oneShotOptions = {
  model: MODEL,
  max_tokens: 16000,
  output_config: { effort: 'low' },
  betas: ['server-side-fallback-2026-07-01'],
  fallbacks: 'default',
};

const textOf = (response) =>
  response.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();

/**
 * Feature: "Explain this meme". Claude looks at the image and explains the joke.
 * Returns { explanation } or { error }.
 */
export async function explainMeme(imageUrl, title) {
  try {
    const response = await client.beta.messages.create({
      ...oneShotOptions,
      system:
        'You explain internet memes to someone who did not get the joke. ' +
        'Reply in 2-3 short, casual sentences: what the image/format shows, and why it is funny. ' +
        'Mention the meme template or reference by name if you recognise it. No preamble, no markdown.',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'url', url: imageUrl } },
            { type: 'text', text: `Meme title: "${title || 'untitled'}". Explain the joke.` },
          ],
        },
      ],
    });

    if (response.stop_reason === 'refusal') {
      return { error: "This one's a mystery even to me. Try another meme!" };
    }
    const explanation = textOf(response);
    return explanation ? { explanation } : { error: 'No explanation this time, try again.' };
  } catch (err) {
    if (err instanceof Anthropic.BadRequestError) {
      // Usually: the image URL could not be fetched or is an unsupported format.
      console.warn('explainMeme bad request:', err.message);
      return { error: "I couldn't load this meme's image to look at it." };
    }
    if (err instanceof Anthropic.RateLimitError) return { error: 'Too many requests, try again in a minute.' };
    console.error('explainMeme failed:', err?.status, err?.message);
    return { error: 'The AI is busy right now. Try again shortly.' };
  }
}

// ---------------------------------------------------------------------------
// Feature: "Meme Genie" (v2). Meme titles come from Reddit post titles and rarely describe
// the meme, so picking by title alone gave off-topic results. Now:
//   1) a cheap text pass shortlists candidates from titles + cached AI captions,
//   2) Claude LOOKS at the shortlisted images (or reads their cached caption) and keeps only
//      memes that truly fit the vibe, with a one-line reason for each,
//   3) captions it writes are returned so the caller can cache them (later searches get
//      smarter and cheaper).
// ---------------------------------------------------------------------------

const SHORTLIST_SIZE = 16;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);

const shortlistSchema = {
  type: 'object',
  properties: {
    picks: { type: 'array', description: 'Candidate numbers worth a closer look, most promising first.', items: { type: 'integer' } },
  },
  required: ['picks'],
  additionalProperties: false,
};

const judgeSchema = {
  type: 'object',
  properties: {
    picks: {
      type: 'array',
      description: 'Only memes that genuinely fit the vibe, best first. May be empty.',
      items: {
        type: 'object',
        properties: {
          n: { type: 'integer', description: 'The meme number (#n).' },
          why: { type: 'string', description: 'Max 14 words: how this meme matches the vibe.' },
        },
        required: ['n', 'why'],
        additionalProperties: false,
      },
    },
    captions: {
      type: 'array',
      description: 'For EVERY meme shown as an image: a factual description to cache.',
      items: {
        type: 'object',
        properties: {
          n: { type: 'integer' },
          caption: { type: 'string', description: 'Max 35 words: what the image shows plus the text written on it.' },
        },
        required: ['n', 'caption'],
        additionalProperties: false,
      },
    },
    line: { type: 'string', description: 'One short, playful sentence to the user about the picks (or about finding none).' },
  },
  required: ['picks', 'captions', 'line'],
  additionalProperties: false,
};

// Downloads an image ourselves (so one dead link can't fail the whole request) and returns a
// base64 image block, or null if it can't be used.
async function imageBlock(url) {
  try {
    const res = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: 7000,
      maxContentLength: 4.5 * 1024 * 1024,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; WeeChatBot/1.0)' },
    });
    const type = String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!IMAGE_TYPES.has(type)) return null;
    return { type: 'image', source: { type: 'base64', media_type: type, data: Buffer.from(res.data).toString('base64') } };
  } catch {
    return null;
  }
}

async function shortlist(vibe, candidates) {
  const list = candidates
    .map((c, i) => `${i}. ${c.title || 'untitled'}${c.aiCaption ? ` | shows: ${c.aiCaption}` : ''}`)
    .join('\n');
  const response = await client.beta.messages.create({
    ...oneShotOptions,
    max_tokens: 4000,
    output_config: { effort: 'low', format: { type: 'json_schema', schema: shortlistSchema } },
    system:
      `You pre-select memes for a vibe. Titles are often vague Reddit titles, so be generous: pick up to ${SHORTLIST_SIZE} ` +
      'candidates that could plausibly fit (theme, emotion, situation). A later step looks at the actual images.',
    messages: [{ role: 'user', content: `Vibe: "${vibe}"\n\nMemes:\n${list}` }],
  });
  if (response.stop_reason === 'refusal') return { refused: true, picks: [] };
  const data = JSON.parse(textOf(response));
  const picks = [...new Set(Array.isArray(data.picks) ? data.picks : [])]
    .filter((n) => Number.isInteger(n) && n >= 0 && n < candidates.length)
    .slice(0, SHORTLIST_SIZE);
  return { picks };
}

/**
 * candidates: [{ title, imageUrl, aiCaption? }]. Returns
 * { picks: [{ index, why }], captions: [{ index, caption }], line } or { error }.
 */
export async function pickMemesForVibe(vibe, candidates, maxPicks = 4) {
  try {
    const first = await shortlist(vibe, candidates);
    if (first.refused) return { error: 'The genie passed on that vibe. Try another!' };
    if (!first.picks.length) return { picks: [], captions: [], line: "Nothing in the feed matches that vibe yet. Try another!" };

    // Build the closer look: cached caption as text, otherwise the image itself.
    const shown = []; // meme numbers (#n) whose image was attached -> candidate index
    const blocks = await Promise.all(
      first.picks.map(async (idx, k) => {
        const c = candidates[idx];
        const n = k + 1;
        if (c.aiCaption) return [{ type: 'text', text: `#${n} (described): ${c.aiCaption} | title: ${c.title || ''}` }];
        const img = await imageBlock(c.imageUrl);
        if (!img) return [{ type: 'text', text: `#${n} (image unavailable) title: ${c.title || ''}` }];
        shown.push(n);
        return [{ type: 'text', text: `#${n} title: ${c.title || ''}` }, img];
      })
    );

    const response = await client.beta.messages.create({
      ...oneShotOptions,
      max_tokens: 8000,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: judgeSchema } },
      system:
        'You are Meme Genie. Look carefully at each meme: the picture AND the words written on it. ' +
        `Pick up to ${maxPicks} memes that someone feeling the given vibe would genuinely relate to or send to a friend. ` +
        'Be strict: a meme must clearly connect to the vibe (its situation, emotion or topic). Return fewer, or none, ' +
        'rather than off-topic or merely random funny memes. For each pick write a short "why" linking it to the vibe. ' +
        'Also write a factual caption for every meme that was shown as an image.',
      messages: [
        {
          role: 'user',
          content: [{ type: 'text', text: `Vibe: "${vibe}"\nMemes:` }, ...blocks.flat(), { type: 'text', text: 'Now choose.' }],
        },
      ],
    });
    if (response.stop_reason === 'refusal') return { error: 'The genie passed on that vibe. Try another!' };

    let data;
    try {
      data = JSON.parse(textOf(response));
    } catch {
      return { error: 'The genie got confused. Try again!' };
    }
    const toIndex = (n) => (Number.isInteger(n) && n >= 1 && n <= first.picks.length ? first.picks[n - 1] : null);
    const seen = new Set();
    const picks = (Array.isArray(data.picks) ? data.picks : [])
      .map((p) => ({ index: toIndex(p?.n), why: typeof p?.why === 'string' ? p.why.slice(0, 140) : '' }))
      // A pick without a real reason is a weak match: drop it.
      .filter((p) => p.index !== null && p.why.trim().length >= 8 && !seen.has(p.index) && seen.add(p.index))
      .slice(0, maxPicks);
    const shownSet = new Set(shown);
    const captions = (Array.isArray(data.captions) ? data.captions : [])
      .filter((c) => shownSet.has(c?.n) && typeof c.caption === 'string' && c.caption.trim())
      .map((c) => ({ index: toIndex(c.n), caption: c.caption.trim().slice(0, 300) }))
      .filter((c) => c.index !== null);

    console.log(`genie "${vibe}": shortlist ${first.picks.length}, images ${shown.length}, picks ${picks.length}, new captions ${captions.length}`);
    return { picks, captions, line: typeof data.line === 'string' ? data.line : '' };
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return { error: 'Too many wishes, try again in a minute.' };
    console.error('pickMemesForVibe failed:', err?.status, err?.message);
    return { error: 'The genie is napping. Try again shortly.' };
  }
}

export function resetChatHistory(userId) {
  histories.delete(userId);
}

export default chatWithClaude;
