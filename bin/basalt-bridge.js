#!/usr/bin/env node
import { timingSafeEqual } from 'node:crypto'
import { createServer, request } from 'node:http'

const key = process.env.BASALT_API_KEY
const gateway = process.env.BASALT_BRIDGE_HOST
if (!key || !gateway || gateway === '0.0.0.0' || gateway === '::') {
  throw new Error('Set BASALT_API_KEY and BASALT_BRIDGE_HOST to the Docker bridge address')
}

const expected = Buffer.from(`Bearer ${key}`)
createServer((incoming, outgoing) => {
  const credential = Buffer.from(incoming.headers.authorization ?? '')
  if (credential.length !== expected.length || !timingSafeEqual(credential, expected)) {
    outgoing.writeHead(401).end()
    return
  }
  if (incoming.method !== 'POST' || incoming.url !== '/v1/chat/completions') {
    outgoing.writeHead(404).end()
    return
  }

  const upstream = request('http://127.0.0.1:8081/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, response => {
    outgoing.writeHead(response.statusCode, {
      'Content-Type': response.headers['content-type'] ?? 'application/json'
    })
    response.pipe(outgoing)
  })
  upstream.on('error', () => {
    if (outgoing.headersSent) outgoing.destroy()
    else outgoing.writeHead(502).end()
  })
  outgoing.on('close', () => upstream.destroy())
  incoming.pipe(upstream)
}).listen(8081, gateway)
