// A local stand-in for a Supabase project, built from real parts, for the end-to-end checks
// (check-accounts.mjs, check-nudges.mjs):
//   - Postgres: PGlite (in-process) with every migration in supabase/migrations applied, after
//     the pieces Supabase provides around them (roles, auth.users, auth.uid(), default grants)
//   - the REST API: PostgREST, the server Supabase itself runs (downloaded once, cached)
// Auth and the gateway that puts /rest/v1 in front are each script's own.
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { spawn, execFileSync } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { join } from 'node:path'
import pg from 'pg'

const root = new URL('../..', import.meta.url).pathname

/** A port nothing is using right now (ask the OS for one). */
export const freePort = () => new Promise((resolve) => {
  const probe = net.createServer().listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)) })
})

const b64url = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url')

/**
 * Starts Postgres + PostgREST. `skipMigration(file)` leaves a migration out (NO_NUDGE runs).
 * Returns { client (pg, as postgres), sql(q, params) → rows, restUrl, secret, jwt(claims), stop() }.
 */
export async function startLocalSupabase({ debug = false, skipMigration = () => false } = {}) {
  const [PG_PORT, REST_PORT] = [await freePort(), await freePort()]
  const SECRET = randomBytes(32).toString('hex')
  // ─── Postgres (PGlite) ──────────────────────────────────────────────────────

  const db = await PGlite.create()
  // What Supabase provides around the migrations: roles, auth.users, auth.uid() (as Supabase
  // defines it: the `sub` claim of the request's JWT, set by PostgREST).
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text not null unique, raw_user_meta_data jsonb not null default '{}');
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(
        nullif(current_setting('request.jwt.claim.sub', true), ''),
        (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
      )::uuid $$;
    grant usage on schema auth to anon, authenticated, service_role;
  `)
  // Supabase's default privileges, set before the migrations so their REVOKEs take effect.
  await db.exec(`
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant select, insert, update, delete on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  `)
  for (const file of readdirSync(join(root, 'supabase/migrations')).filter((f) => f.endsWith('.sql') && !skipMigration(f)).sort()) {
    await db.exec(readFileSync(join(root, 'supabase/migrations', file), 'utf8'))
  }


  // PGlite answers an error inside an extended-protocol batch with ErrorResponse *and* an early
  // ReadyForQuery; real Postgres sends ReadyForQuery only at the batch's Sync and ignores the rest
  // of the batch until then. PostgREST (libpq pipelining) treats the extra message as a broken
  // connection, so behave like Postgres here.
  {
    const original = db.execProtocolRawStream.bind(db)
    let skipUntilSync = false
    const concat = (parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length } return out }
    db.execProtocolRawStream = async (message, options) => {
      const type = String.fromCharCode(message[0])
      const extended = 'PBDEHC'.includes(type) && message.length >= 5
      if (type === 'S') { skipUntilSync = false; return original(message, options) }
      if (!extended) return original(message, options)
      if (skipUntilSync) return
      const chunks = []
      // Copy: PGlite passes a view into its WebAssembly memory, valid only during the callback.
      await original(message, { ...options, onRawData: (d) => chunks.push(d.slice()) })
      const all = concat(chunks)
      const keep = []
      let sawError = false
      for (let i = 0; i < all.length;) {
        const t = String.fromCharCode(all[i])
        const len = new DataView(all.buffer, all.byteOffset + i + 1, 4).getInt32(0)
        const msg = all.slice(i, i + 1 + len)
        if (t === 'E') sawError = true
        if (!(t === 'Z' && sawError)) keep.push(msg)
        i += 1 + len
      }
      if (sawError) skipUntilSync = true
      if (keep.length) options.onRawData(concat(keep))
    }
  }

  const socket = new PGLiteSocketServer({ db, port: PG_PORT, host: '127.0.0.1', maxConnections: 4 })
  await socket.start()

  // The test's own SQL goes through the socket too, as an ordinary Postgres client. PGlite is one
  // session shared by every connection; the socket server keeps each connection's transaction
  // together, so a test write can't land inside one of PostgREST's (read-only) transactions.
  const client = new pg.Client({ host: '127.0.0.1', port: PG_PORT, user: 'postgres', database: 'postgres' })
  await client.connect()

  // ─── PostgREST ──────────────────────────────────────────────────────────────

  async function postgrestBinary() {
    if (process.env.POSTGREST_BIN) return process.env.POSTGREST_BIN
    const version = 'v16.4'
    const asset = {
      'darwin-arm64': 'macos-aarch64', 'darwin-x64': 'macos-x86-64',
      'linux-x64': 'linux-static-x86-64', 'linux-arm64': 'linux-static-aarch64',
    }[`${process.platform}-${process.arch}`]
    if (!asset) throw new Error(`No PostgREST build for ${process.platform}-${process.arch}; set POSTGREST_BIN`)
    const dir = join(root, 'node_modules/.cache', `postgrest-${version}`)
    const bin = join(dir, 'postgrest')
    if (existsSync(bin)) {
      // A run killed mid-way can leave its PostgREST behind; stop it (only this cached binary).
      try { execFileSync('pkill', ['-f', bin]) } catch { /* none running */ }
      return bin
    }
    mkdirSync(dir, { recursive: true })
    const url = `https://github.com/PostgREST/postgrest/releases/download/${version}/postgrest-${version}-${asset}.tar.xz`
    console.log(`Downloading PostgREST ${version} (${asset})…`)
    const res = await fetch(url)
    if (!res.ok) throw new Error(`Download failed: ${res.status} ${url}`)
    writeFileSync(join(dir, 'postgrest.tar.xz'), Buffer.from(await res.arrayBuffer()))
    execFileSync('tar', ['xf', 'postgrest.tar.xz'], { cwd: dir })
    return bin
  }

  const postgrest = spawn(await postgrestBinary(), [], {
    env: {
      ...process.env,
      PGRST_DB_URI: `postgres://postgres@127.0.0.1:${PG_PORT}/postgres`,
      PGRST_DB_SCHEMAS: 'public',
      PGRST_DB_ANON_ROLE: 'anon',
      PGRST_JWT_SECRET: SECRET,
      PGRST_SERVER_PORT: String(REST_PORT),
      PGRST_SERVER_HOST: '127.0.0.1',
      PGRST_DB_POOL: '1',
      PGRST_DB_CHANNEL_ENABLED: 'false',
      PGRST_DB_PREPARED_STATEMENTS: 'false', // PGlite is one session shared by every connection
      PGRST_DB_MAX_ROWS: '1000', // Supabase's default page limit, so paging is tested for real
      PGRST_LOG_LEVEL: debug ? 'info' : 'crit',
    },
  })
  // Never leave PostgREST running (it would hold the port for the next run), even after a crash.
  const stopPostgrest = () => { try { postgrest.kill() } catch { /* already gone */ } }
  process.on('exit', stopPostgrest)
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGPIPE']) process.on(signal, () => { stopPostgrest(); process.exit(130) })
  process.on('uncaughtException', (e) => { console.error(e); stopPostgrest(); process.exit(1) })
  process.on('unhandledRejection', (e) => { console.error(e); stopPostgrest(); process.exit(1) })
  postgrest.stdout.on('data', (d) => debug && process.stdout.write(`[postgrest] ${d}`))
  postgrest.stderr.on('data', (d) => debug && process.stdout.write(`[postgrest] ${d}`))
  for (let i = 0; ; i++) {
    try { if ((await fetch(`http://127.0.0.1:${REST_PORT}/`)).ok) break } catch { /* not up yet */ }
    if (i > 100) throw new Error('PostgREST did not start')
    await new Promise((r) => setTimeout(r, 100))
  }


  function jwt(claims) {
    const head = b64url({ alg: 'HS256', typ: 'JWT' }), body = b64url(claims)
    return `${head}.${body}.${createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url')}`
  }
  const sql = async (q, params = []) => (await client.query(q, params)).rows
  async function stop() {
    await client.end().catch(() => {})
    stopPostgrest()
    await socket.stop().catch(() => {})
  }
  return { db, client, sql, restUrl: `http://127.0.0.1:${REST_PORT}`, secret: SECRET, jwt, stop }
}
