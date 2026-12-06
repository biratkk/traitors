/*
 * Isolated PostgREST-ish RPC server for the shared-game browser tests.
 *
 * It applies every migration in supabase/migrations to a fresh in-memory
 * PGlite database and exposes the RPC functions under the paths that
 * supabase-js calls. It never talks to a hosted project and needs no
 * credentials.
 *
 * Test-only SQL is available at POST /__test__/sql so a browser test can move
 * timers or read rows without exposing a public production RPC. The endpoint
 * is enabled by default because this process is only started by the test
 * configuration.
 */
const { PGlite } = require('@electric-sql/pglite')
const { readdir, readFile } = require('node:fs/promises')
const { createServer } = require('node:http')
const path = require('node:path')

const PORT = Number(process.env.PGLITE_PORT || 54330)
const MIGRATIONS = path.resolve(__dirname, '../../supabase/migrations')

function send(response, status, body) {
  response.writeHead(status, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': '*',
    'Content-Type': 'application/json',
  })
  response.end(body === undefined ? undefined : JSON.stringify(body))
}

async function readJson(request) {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  return JSON.parse(Buffer.concat(chunks).toString() || '{}')
}

async function main() {
  const db = await PGlite.create()
  await db.exec('create role anon; create role authenticated;')
  for (const name of (await readdir(MIGRATIONS)).sort()) {
    if (!name.endsWith('.sql')) continue
    await db.exec(await readFile(path.join(MIGRATIONS, name), 'utf8'))
  }

  const server = createServer(async (request, response) => {
    if (request.method === 'OPTIONS') return send(response, 204)

    if (request.method === 'GET' && request.url === '/health') {
      return send(response, 200, { ok: true })
    }

    // Test-only expiry control. Kept narrow and unavailable to browser origins
    // so a page running the app can never reach it.
    if (request.method === 'POST' && request.url === '/__test__/expire') {
      if (request.headers.origin) {
        return send(response, 403, { message: 'Not allowed', code: 'P0001' })
      }
      try {
        const { code, phase = null } = await readJson(request)
        if (typeof code !== 'string' || (phase !== null && typeof phase !== 'string')) {
          throw new Error('Invalid expiry request')
        }
        const result = await db.query(
          `update public.game_rooms
             set phase_ends_at = now() - interval '1 second'
           where code = upper(trim($1))
             and ($2::text is null or phase = $2)
           returning code`,
          [code, phase],
        )
        return send(response, 200, { expired: result.rows.length })
      } catch (error) {
        return send(response, 400, {
          message: error.message,
          code: error.code || 'P0001',
        })
      }
    }

    const rpc = /^\/rest\/v1\/rpc\/([a-z][a-z0-9_]*)(?:\?.*)?$/.exec(
      request.url,
    )
    if (request.method !== 'POST' || !rpc) {
      return send(response, 403, { message: 'Not allowed', code: 'P0001' })
    }

    try {
      const args = await readJson(request)
      if (Object.keys(args).some((key) => !/^[a-z][a-z0-9_]*$/.test(key))) {
        throw new Error('Invalid argument')
      }
      const named = Object.keys(args).map(
        (key, index) => `${key} => $${index + 1}`,
      )
      const result = await db.transaction(async (tx) => {
        await tx.exec('set local role anon')
        return tx.query(
          `select public.${rpc[1]}(${named.join(', ')}) as result`,
          Object.values(args),
        )
      })
      return send(response, 200, result.rows[0]?.result ?? null)
    } catch (error) {
      return send(response, 400, {
        message: error.message,
        code: error.code || 'P0001',
      })
    }
  })

  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Isolated PGlite RPC server on http://127.0.0.1:${PORT}`)
  })

  const close = () => {
    server.close(() => {
      db.close().finally(() => process.exit(0))
    })
  }
  process.on('SIGINT', close)
  process.on('SIGTERM', close)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
