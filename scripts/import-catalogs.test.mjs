import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildCatalog } from './import-catalogs.mjs'
import { assertOfficialPricing } from './official-pricing.mjs'

const previous = entries => ({ _meta: { schemaVersion: 1, version: '2026-10-13.1', sources: [] }, ...entries })
const model = (id, extra = {}) => ({ id, name: id, reasoning: false, tool_call: false, modalities: { input: ['text'], output: ['text'] }, limit: { context: 32000, output: 4000 }, ...extra })
const feeds = (extra = {}) => ({ 'models-dev': {}, 'models-dev-canonical': {}, 'openrouter-all': { data: [] }, litellm: {}, ...extra })

test('the maintained supplements can be imported with their source attribution', () => {
  const verified = JSON.parse(readFileSync(new URL('../sources/verified-models.json', import.meta.url), 'utf8'))
  const { database } = buildCatalog(previous({}), feeds({ verified }), '2026-11-11.1')
  for (const [id, entry] of Object.entries(verified)) {
    assert.ok(entry.source?.url?.startsWith('https://'), id)
    assert.ok(database._meta.sources.includes(entry.source.url), id)
    assert.equal(database[id].contextWindow, entry.contextWindow, id)
  }
})

test('November refresh includes verified new models without reviving rejected candidates', () => {
  const database = JSON.parse(readFileSync(new URL('../v1/modelDatabase.json', import.meta.url), 'utf8'))
  for (const id of ['claude-fable-5-2', 'anthropic/claude-fable-5.2', 'claude-mythos-5-2']) {
    assert.equal(database[id].thinkingOff, false, id)
    assert.equal(database[id].pricing.input, 8, id)
    assert.deepEqual(database[id].reasoningEfforts, ['low', 'medium', 'high', 'xhigh', 'max'], id)
  }
  assert.equal(database['gemini-4-carbon'].maxOutput, 65536)
  assert.equal(database['cohere/embed-5-pro'].dimensions, 2048)
  assert.equal(database['gpt-image-2.6-flare'].pricing, undefined)
  assert.equal(database['gpt-image-2.6-flare'].modalityPricing.image.output, 30)
  assert.equal(database['meta-llama/llama-3-8b-instruct'].maxOutput, 8192)
  assert.equal(database['ministral-3b-2512'].contextWindow, 262144)
  for (const id of ['gpt-6-rosalind', 'gpt-6-cyber', 'gpt-6-astra-law', 'together-ai-8.1b-21b', '~unbiased/pareto-latest']) assert.equal(database[id], undefined, id)
  for (const [id, entry] of Object.entries(database)) {
    if (id === '_meta') continue
    for (const target of [entry.aliasOf, entry.variantOf].filter(Boolean)) assert.ok(database[target], `${id}: ${target}`)
    if (entry.contextWindow > 0 && entry.maxOutput !== undefined) assert.ok(entry.maxOutput <= entry.contextWindow, id)
  }
})

test('published catalog preserves Codex windows and independently priced variants', () => {
  const database = JSON.parse(readFileSync(new URL('../v1/modelDatabase.json', import.meta.url), 'utf8'))
  for (const id of ['gpt-6.1-terra', 'openai/gpt-6.1-terra']) {
    assert.equal(database[id].contextWindow, 500000)
    assert.equal(database[id].pricing.input, 1)
    assert.deepEqual(database[id].reasoningEfforts, ['low', 'medium', 'high', 'xhigh', 'max'])
  }
  const codex = JSON.parse(readFileSync(new URL('../sources/codex-models-2026-11-24.json', import.meta.url), 'utf8'))
  for (const [name, reference] of Object.entries(codex.models)) {
    if (reference.source !== 'live') continue
    for (const id of [name, 'openai/' + name]) assert.equal(database[id].contextWindow, reference.contextWindow, id)
  }
  for (const name of ['gpt-6.2-astra', 'gpt-6.2-sol']) {
    assert.equal(database['openai-codex/' + name].contextWindow, codex.models[name].contextWindow, name)
  }
  assert.equal(database['gpt-6.1-terra'].thinkingOff, false)
  assert.equal(database['gpt-5.4'].contextWindow, codex.models['gpt-5.4'].contextWindow)
  assert.equal(database['gpt-5.4-mini'].contextWindow, codex.models['gpt-5.4-mini'].contextWindow)
  assert.equal(database['gpt-5.4-nano'].contextWindow, codex.fallback.contextWindow)
  assert.equal(database['openai/gpt-6.1-terra-pro:batch'].contextWindow, codex.models['gpt-6.1-terra'].contextWindow)
  assert.equal(database['gpt-4o'].contextWindow, 128000)
  assert.deepEqual(database['gpt-5.5-pro'].reasoningEfforts, ['low', 'medium', 'high', 'xhigh'])
  assert.equal(database['openai-codex/gpt-6-astra'].contextWindow, 272000)
  assert.equal(database['openai-codex/gpt-6.1-sol'].contextWindow, 500000)
  assert.equal(database['gpt-6.1-sol'].contextWindow, 500000)
  assert.equal(database['gpt-6.1-sol'].pricingSource.kind, 'catalog')
  for (const id of ['kimi-k3.1-pro', 'moonshotai/kimi-k3.1-pro']) {
    assert.equal(database[id].thinkingOff, false)
    assert.equal(database[id].maxOutput, 1048576)
    assert.equal(database[id].pricing.output, 10)
  }
  assert.equal(database['kimi-k3.1-pro-highspeed'].pricing.output, 20)
  for (const id of ['minimax-m3.1-flash', 'minimax/minimax-m3.1-flash']) {
    assert.equal(database[id].thinkingOff, false)
    assert.equal(database[id].maxOutput, 524288)
    assert.equal(database[id].pricing.output, 0.6)
  }
  assert.equal(database['gemini-4-argon'].maxOutput, 32768)
  assert.equal(database['google/gemini-4-argon'].maxOutput, 943718)
  assert.equal(database['inception/mercury-3'].pricing.output, 0.35)
  assert.deepEqual(database['openai/gpt-6.1-terra:batch'].pricing, { input: 0.5, output: 2.5, cachedInput: 0.025 })
  assert.equal(database['openai/gpt-6.2-astra-pro:batch'].contextWindow, codex.models['gpt-6.2-astra'].contextWindow)
  assert.equal(database['openai/gpt-6.2-astra-pro:batch'].pricing.output, 20)
  assert.equal(database['openai-codex/gpt-6.2-astra'].pricing, undefined)
  assert.deepEqual(database['nvidia/nemotron-3.5-lightning:free'].pricing, { input: 0, output: 0 })
  assert.equal(database['nvidia/nemotron-3.5-lightning'].pricing.output, 0.2)
  assert.equal(database['accounts/fireworks/models/ember-1'].pricing.output, 15)
  assert.equal(database['accounts/fireworks/routers/glm-5p3-fast'].pricing.output, 6.6)
  assert.equal(database['microsoft/mai-image-2.7'].modalityPricing.image.output, 34)
  assert.equal(database['microsoft/mai-image-2.7'].pricing, undefined)
  assert.equal(database['openrouter/auto'].pricing, undefined)
  for (const id of ['mai-code-2', 'microsoft/mai-code-2']) {
    assert.equal(database[id].pricing, undefined, id)
  }
  for (const id of ['glm-5.4', 'zhipuai/glm-5.4', 'z-ai/glm-5.4']) {
    assert.deepEqual(database[id].pricing, { input: 1.4, output: 4.4, cachedInput: 0.26 }, id)
    assert.equal(database[id].pricingSource.url, 'https://docs.z.ai/guides/overview/pricing', id)
  }
  assert.deepEqual(database['beatapi/glm-5.4'].pricing, { input: 0.56, output: 1.76, cachedInput: 0.104 })
  assert.equal(database['beatapi/glm-5.4'].pricingSource.url, 'https://beatapi.io/glm-5-4-api')
  assert.deepEqual(database['aihubmix/coding-glm-5.4'].pricing, { input: 0.12, output: 0.44, cachedInput: 0.03 })
  assert.deepEqual(database['gemini-4-carbon'].pricing, { input: 4, output: 20, cachedInput: 0.2 })
  assert.deepEqual(database['google/gemini-4-carbon:batch'].pricing, { input: 2, output: 10, cachedInput: 0.1 })
  assert.deepEqual(database['tencent/hy4-flash'].pricing, { input: 0.07, output: 0.281, cachedInput: 0.003 })
  for (const id of ['ergo-1.0', 'amazon/ergo-1.0', 'amazon-fmr/ergo']) {
    assert.equal(database[id].contextWindow, 1048576, id)
    assert.equal(database[id].maxOutput, 131072, id)
    assert.equal(database[id].thinkingOff, false, id)
    assert.deepEqual(database[id].pricing, { input: 1, output: 3, cachedInput: 0.03 }, id)
  }
  assert.equal(database['step-5'].maxOutput, 65536)
  assert.equal(database['stepfun/step-5'].maxOutput, 64000)
  for (const id of ['step-5', 'stepfun/step-5']) {
    assert.equal(database[id].contextWindow, 1000000, id)
    assert.deepEqual(database[id].reasoningEfforts, ['low', 'medium', 'high', 'xhigh', 'max'], id)
    assert.deepEqual(database[id].pricing, { input: 1, output: 2.7, cachedInput: 0.1 }, id)
  }
  assert.equal(database['ling-3.2-air'].pricing, undefined)
  assert.deepEqual(database['inclusionai/ling-3.2-air'].pricing, { input: 0.5, output: 1, cachedInput: 0.05 })
  assert.equal(database['flint-v1.1'].pricing, undefined)
  assert.deepEqual(database['recursive/flint-v1.1:free'].pricing, { input: 0, output: 0 })
  assert.equal(database['pplx-embed-v2-context-0.6b'].dimensions, 1024)
  assert.equal(database['pplx-embed-v2-context-9b'].dimensions, 2048)
  assert.equal(database['perplexity/pplx-embed-v2-context-9b'].pricing.input, 0.12)
  assert.equal(database['perplexity/pplx-embed-v2-context-9b'].modalityPricing.image.input, 0.42)
  assert.equal(database['hy-mt3-7b'].contextWindow, 8192)
  assert.equal(database['gpt-6.2-astra-healthcare'].contextWindow, codex.models['gpt-6.2-astra'].contextWindow)
  assert.equal(database['gpt-6.2-sol-healthcare'].contextWindow, codex.models['gpt-6.2-sol'].contextWindow)
  for (const id of ['claude-sonnet-4.5', 'gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-omni-1.1-flash', 'gpt-image-1.5', 'gpt-image-1-mini', 'chatgpt-image-latest', 'grok-code-fast', 'pixtral-large-latest']) {
    assert.equal(database[id], undefined, id)
  }
  assert.ok(database['glm-5.2'])
  assert.ok(database['gemini-omni-1.2-flash'])
  assert.equal(database['github-copilot/mai-code-2'].pricingTiers[0].pricing.output, 5)
  assert.equal(database['muse-ember-1.0'].pricingTiers[0].pricing.output, 1.5)
  assert.equal(database['longcat-2.5'].pricing.cachedInput, 0.006)
  assert.equal(database['x-ai/grok-4.7:batch'].pricing.output, 4.8)
  assert.equal(database['longcat-2.5-preview'].pricing, undefined)
  assert.equal(database['gpt-4.1-nano'], undefined)
  assert(database['gpt-4.1']) // A future retirement announcement is not a shutdown.
})

test('official prices replace stale imports, use a fixed FX rate, and leave unverified billing unknown', () => {
  const original = previous({
    reasoner: { displayName: 'Reasoner', contextWindow: 32000, capabilities: {}, pricing: { input: 99, output: 199, cachedInput: 9 } },
    'vendor/reasoner': { displayName: 'Hosted', contextWindow: 8000, capabilities: {}, aliasOf: 'reasoner', pricing: { input: 8 } },
    'vendor/reasoner:free': { displayName: 'Free route', contextWindow: 8000, capabilities: {}, variantOf: 'reasoner', pricing: { input: 0, output: 0 } },
    'gateway/scoped': { displayName: 'Scoped', contextWindow: 8000, capabilities: {} },
    'scoped': { displayName: 'Bare alias', contextWindow: 8000, capabilities: {}, aliasOf: 'gateway/scoped' },
    'other/scoped': { displayName: 'Other route', contextWindow: 8000, capabilities: {}, source: { curatedBase: 'gateway/scoped' } },
    unknown: { displayName: 'Unknown', contextWindow: 32000, capabilities: {}, pricing: { input: 0 }, unitPricing: { output_cost_per_image: 0.04 } },
    image: { displayName: 'Image', contextWindow: 0, capabilities: { imageGeneration: true }, pricing: { input: 0, output: 0 } },
  })
  const policy = {
    schemaVersion: 1, asOf: '2026-10-16',
    exchangeRate: { date: '2026-10-16', cnyPerUsd: 6.722, source: 'https://bank.example/rate' },
    models: {
      reasoner: { currency: 'CNY', kind: 'catalog', pricing: { input: 6.722, output: 13.444 }, source: 'https://lab.example/pricing', region: 'China' },
      'gateway/scoped': { currency: 'USD', routeOnly: true, pricing: { input: 1, output: 3 }, source: 'https://gateway.example/pricing' },
      image: { currency: 'USD', unitPricing: { output_cost_per_image: 0.025 }, source: 'https://lab.example/images' },
    },
  }
  const result = buildCatalog(original, feeds({ officialPricing: policy }), '2026-10-16.2')
  assert.deepEqual(result.database.reasoner.pricing, { input: 1, output: 2 })
  assert.deepEqual(result.database['vendor/reasoner'].pricing, { input: 1, output: 2 })
  assert.equal(result.database['vendor/reasoner'].contextWindow, 8000)
  assert.equal(result.database.reasoner.pricingSource.exchangeRate.cnyPerUsd, 6.722)
  assert.equal(result.database.reasoner.pricingSource.kind, 'catalog')
  for (const id of ['unknown', 'vendor/reasoner:free', 'image']) assert.equal('pricing' in result.database[id], false, id)
  assert.deepEqual(result.database['gateway/scoped'].pricing, { input: 1, output: 3 })
  for (const id of ['scoped', 'other/scoped']) assert.equal(result.database[id].pricing, undefined, id)
  assert.equal('unitPricing' in result.database.unknown, false)
  assert.equal(result.database.image.unitPricing.output_cost_per_image, 0.025)
  assert.equal(original.reasoner.pricing.input, 99)
  assert.doesNotThrow(() => assertOfficialPricing(result.database, policy))
  result.database.unknown.pricing = { input: 0, output: 0 }
  assert.throws(() => assertOfficialPricing(result.database, policy), /unknown.pricing/)
})

test('curated values survive imports and normalized ID spellings, while first-party pricing wins over hosted prices', () => {
  const original = previous({ 'claude-sample-4.5': { displayName: 'Curated', contextWindow: 200000, maxOutput: 64000, capabilities: { reasoning: true }, pricing: { input: 9 }, reasoningEfforts: ['high', 'max'] } })
  const result = buildCatalog(original, feeds({
    'models-dev': { anthropic: { models: {
      'claude-sample-4-5': model('claude-sample-4-5', { cost: { input: 1, output: 2 } }),
      'lab-sample-1': model('lab-sample-1', { cost: { input: 3, output: 4 } }),
    } }, deepinfra: { models: { 'lab-sample-1': model('lab-sample-1', { cost: { input: 0.1, output: 0.2 } }) } } },
    'models-dev-canonical': { 'anthropic/claude-sample-4-5': model('anthropic/claude-sample-4-5') },
  }), '2026-10-13.2')
  assert.equal(result.database['anthropic/claude-sample-4-5'].contextWindow, 200000)
  assert.equal(result.database['claude-sample-4.5'].pricing.input, 9)
  assert.equal(result.database['claude-sample-4-5'].contextWindow, 200000)
  assert.deepEqual(result.database['claude-sample-4-5'].reasoningEfforts, ['high', 'max'])
  assert.equal(result.database['lab-sample-1'].pricing.input, 3)
  assert.equal(original._meta.version, '2026-10-13.1')
})

test('OpenRouter token prices convert to USD per million, free variants stay scoped, and missing facts remain unknown', () => {
  const result = buildCatalog(previous({}), feeds({ 'openrouter-all': { data: [
    { id: 'vendor/reasoner-1', name: 'Reasoner', context_length: 100000, architecture: { input_modalities: ['text', 'image'], output_modalities: ['text'] }, pricing: { prompt: '0.000001', completion: '0.000003', input_cache_read: '0.0000001' }, supported_parameters: ['tools', 'reasoning_effort'], reasoning: { supported_efforts: ['low', 'high', 'unknown'] } },
    { id: 'vendor/reasoner-1:free', name: 'Reasoner Free', context_length: 8000, architecture: { input_modalities: ['text'], output_modalities: ['text'] }, pricing: { prompt: '0', completion: '0' } },
    { id: 'vendor/image-1', name: 'Image', context_length: 0, architecture: { input_modalities: ['text'], output_modalities: ['image'] }, pricing: { prompt: '0', completion: '0', image: '0.04' } },
  ] } }), '2026-10-13.2')
  const paid = result.database['vendor/reasoner-1']
  assert.deepEqual(paid.pricing, { input: 1, output: 3, cachedInput: 0.1 })
  assert.equal(paid.capabilities.vision, true)
  assert.equal(paid.capabilities.functionCalling, true)
  assert.deepEqual(paid.reasoningEfforts, ['low', 'high'])
  assert.equal('maxOutput' in paid, false)
  assert.equal(result.database['vendor/reasoner-1:free'].pricing.input, 0)
  assert.equal('reasoner-1:free' in result.database, false)
  assert.equal('pricing' in result.database['vendor/image-1'], false)
})

test('image billing configurations and editor operations are excluded; embeddings retain their actual model dimensions', () => {
  const result = buildCatalog(previous({}), feeds({ litellm: {
    'high/1024-x-1024/gpt-image-1': { litellm_provider: 'openai', mode: 'image_generation', output_cost_per_image: 0.1 },
    'stability/erase': { litellm_provider: 'stability', mode: 'image_edit' },
    'openai/unknown-limits': { litellm_provider: 'openai', mode: 'chat', max_tokens: 9999 },
    'voyage/embed-1': { litellm_provider: 'voyage', mode: 'embedding', max_input_tokens: 32000, output_vector_size: 1024, input_cost_per_token: 0.00000012 },
    'black_forest_labs/flux-example-1': { litellm_provider: 'black_forest_labs', mode: 'image_generation', output_cost_per_image: 0.04 },
  } }), '2026-10-13.2')
  assert.equal('high/1024-x-1024/gpt-image-1' in result.database, false)
  assert.equal('erase' in result.database, false)
  assert.equal('unknown-limits' in result.database, false)
  assert.equal(result.database['embed-1'].capabilities.embedding, true)
  assert.equal(result.database['embed-1'].dimensions, 1024)
  assert.equal(result.database['embed-1'].pricing.input, 0.12)
  assert.equal('maxOutput' in result.database['embed-1'], false)
  assert.equal('pricing' in result.database['flux-example-1'], false)
  assert.equal(result.database['flux-example-1'].unitPricing.output_cost_per_image, 0.04)
})

test('bare aliases require an unambiguous model identity and do not inherit reseller pricing', () => {
  const result = buildCatalog(previous({}), feeds({
    'models-dev-canonical': { 'lab-a/shared-1': model('lab-a/shared-1'), 'lab-b/shared-1': model('lab-b/shared-1'), 'lab-a/unique-1': model('lab-a/unique-1') },
    'models-dev': { deepinfra: { models: { 'lab-c/hosted-1': model('lab-c/hosted-1', { cost: { input: 1, output: 2 } }) } } },
  }), '2026-10-13.2')
  assert.equal('shared-1' in result.database, false)
  assert.equal(result.database['unique-1'].aliasOf, 'lab-a/unique-1')
  assert.equal('pricing' in result.database['hosted-1'], false)
  assert.equal('pricing' in result.database['lab-c/hosted-1'], false)
  assert.equal(result.report.aliases, 2)
})

test('official embedding supplements enrich qualified IDs without altering curated defaults', () => {
  const result = buildCatalog(previous({ 'embed-1': { displayName: 'Custom baseline', contextWindow: 123, dimensions: 512, capabilities: { embedding: true } } }), feeds({
    'models-dev-canonical': { 'vendor/embed-1': model('vendor/embed-1', { type: 'embedding', limit: { context: 32000, output: 0 } }) },
    verified: { 'embed-1': { displayName: 'Embed', contextWindow: 32000, dimensions: 1024, capabilities: { embedding: true }, modelType: 'embedding', source: { catalog: 'Official documentation', url: 'https://vendor.example/models' } } },
  }), '2026-10-13.2')
  assert.equal(result.database['embed-1'].contextWindow, 123)
  assert.equal(result.database['embed-1'].dimensions, 512)
  assert.equal(result.database['vendor/embed-1'].dimensions, 1024)
})


test('official verification can withdraw a dubious source price without inventing a replacement', () => {
  for (const includeAggregate of [true, false]) {
  const result = buildCatalog(previous({}), feeds({ litellm: includeAggregate ? {
    'embed-example-light': { litellm_provider: 'cohere', mode: 'embedding', max_input_tokens: 512, input_cost_per_token: 0.0001 },
  } : {}, verified: {
    'embed-example-light': { displayName: 'Embed', contextWindow: 512, dimensions: 384, capabilities: { embedding: true }, modelType: 'embedding', pricing: null, source: { url: 'https://vendor.example/models' } },
  } }), '2026-10-13.2')
  assert.equal('pricing' in result.database['embed-example-light'], false)
  assert.equal(result.database['embed-example-light'].dimensions, 384)
  }
})

test('Ollama parameter-size and quantization tags keep curated reasoning profiles', () => {
  const result = buildCatalog(previous({ gemma4: { displayName: 'Gemma 4', contextWindow: 262144, capabilities: { reasoning: true }, reasoningEfforts: ['low', 'medium', 'high', 'max'] } }), feeds({
    'models-dev': { 'ollama-cloud': { models: { 'gemma4:31b': model('gemma4:31b', { reasoning: true }) } } },
    litellm: {
      'ollama/gemma4:31b-q4_k_m': { litellm_provider: 'ollama', mode: 'chat', max_input_tokens: 262144, supports_reasoning: true },
      'ollama/gemma4:latest': { litellm_provider: 'ollama', mode: 'chat', max_input_tokens: 262144, supports_reasoning: true },
    },
  }), '2026-10-13.3')
  for (const id of ['gemma4:31b', 'gemma4:31b-q4_k_m', 'gemma4:latest']) {
    assert.equal(result.database[id].displayName, 'Gemma 4')
    assert.deepEqual(result.database[id].reasoningEfforts, ['low', 'medium', 'high', 'max'])
  }
})


test('imports remove retired and obsolete models plus dependent aliases while preserving active embeddings', () => {
  const result = buildCatalog(previous({
    'gpt-3.5-turbo': { contextWindow: 16384, capabilities: {} },
    'old-alias': { contextWindow: 16384, capabilities: {}, aliasOf: 'gpt-3.5-turbo' },
    'alias-chain': { contextWindow: 16384, capabilities: {}, variantOf: 'old-alias' },
    'text-embedding-ada-002': { contextWindow: 8191, capabilities: { embedding: true } },
    'gpt-4o': { contextWindow: 128000, capabilities: {} },
    'gpt-4-1': { contextWindow: 1000000, capabilities: {} },
    'dall-e-3': { contextWindow: 0, capabilities: { imageGeneration: true } },
    'gemini-2.0-flash': { contextWindow: 1000000, capabilities: {} },
  }), feeds({ 'models-dev': { openai: { models: {
    'retired-1': model('retired-1', { status: 'deprecated' }),
    'active-1': model('active-1'),
  } } }, 'models-dev-canonical': {
    'vendor/claude-3-7-sonnet-20250219': model('vendor/claude-3-7-sonnet-20250219'),
    'vendor/llama2:7b': model('vendor/llama2:7b'),
  } }), '2026-10-13.3')
  for (const id of ['gpt-3.5-turbo', 'old-alias', 'alias-chain', 'retired-1', 'vendor/claude-3-7-sonnet-20250219', 'vendor/llama2:7b', 'dall-e-3', 'gemini-2.0-flash']) assert.equal(id in result.database, false, id)
  for (const id of ['text-embedding-ada-002', 'gpt-4o', 'gpt-4-1', 'active-1']) assert.ok(result.database[id], id)
  assert.ok(result.report.removedEntries >= 6)
})
