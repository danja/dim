#!/usr/bin/env node
import Config from '../src/common/Config.js'
import EmbeddingService from '../src/common/embeddings/EmbeddingService.js'
import VectorOperations from '../src/common/vectors/VectorOperations.js'

/**
 * Do Ollama and llama.cpp give the same vectors? Run it before changing
 * EMBEDDING_PROVIDER: the indexes record only the model's name, so a different
 * build of the model would be accepted and quietly make search worse. Needs
 * both servers up (OLLAMA_URL and LLAMACPP_URL). Reads and writes no data.
 *
 *   node bin/embedding-compare.js                 built-in sample texts
 *   node bin/embedding-compare.js "text" "text"   your own
 *
 * Exits 0 when every pair matches, 1 when the indexes would need rebuilding.
 */
const SAME = 0.999
const SAMPLES = [
  'modular synth',
  'Simple recipe for sourdough bread. Flour, water, salt and a starter; prove overnight.',
  'danja/dim. on github.com. repository. Personal information manager over SPARQL and FAISS. javascript, rdf. https://github.com/danja/dim',
  'Perché il caffè è così buono? Naïve café, Zürich, 東京',
  'const x = await fetch(url + "/api?q=1") // {"json": [1, 2, 3]}',
  'The quick brown fox jumps over the lazy dog. '.repeat(40)
]

const texts = process.argv.length > 2 ? process.argv.slice(2) : SAMPLES
try {
  const config = Config.load()
  const [ollama, llamacpp] = ['ollama', 'llamacpp'].map(EMBEDDING_PROVIDER => EmbeddingService.fromConfig(config, { ...process.env, EMBEDDING_PROVIDER }))
  for (const service of [ollama, llamacpp]) if (!(await service.isAvailable())) throw new Error(service.unavailableHint)
  let worst = 1
  for (const text of texts) {
    const [a, b] = [await ollama.embed(text), await llamacpp.embed(text)]
    const score = VectorOperations.cosineSimilarity(a, b)
    worst = Math.min(worst, score)
    console.log(`${score.toFixed(5)}  ${text.replace(/\s+/g, ' ').slice(0, 70)}`)
  }
  const same = worst >= SAME
  console.log(same
    ? '\nSame vectors: the indexes work with either server.'
    : `\nDifferent vectors (lowest ${worst.toFixed(5)}): don't switch without rebuilding both indexes.`)
  process.exitCode = same ? 0 : 1
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
