// Uses only newly created databases on an explicitly selected loopback cluster.
const assert = require('node:assert/strict')
const { createHash, randomBytes } = require('node:crypto')
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')
const { performance } = require('node:perf_hooks')
const { seed } = require('./performance-benchmark.cjs')

const root = path.resolve(__dirname, '..')
const backend = createRequire(path.join(root, 'backend/package.json'))
const { Client } = backend('pg')
const { DataSource } = backend('typeorm')
const { NestFactory } = backend('@nestjs/core')
const tables = ['users', 'collaborators', 'parts', 'part_requests', 'purchases',
  'notifications', 'workspace_assignments', 'meeting_room_reservations', 'migrations']

async function fingerprint(connection) {
  const client = new Client(connection)
  await client.connect()
  try {
    const result = {}
    for (const table of tables) {
      const { rows } = await client.query('SELECT * FROM "' + table + '" ORDER BY id')
      assert(rows.length > 0, 'Expected seeded data in ' + table)
      result[table] = { rows: rows.length, sha256: createHash('sha256').update(JSON.stringify(rows)).digest('hex') }
    }
    const { rows } = await client.query("SELECT sequencename, last_value FROM pg_sequences WHERE schemaname='public' ORDER BY sequencename")
    return { tables: result, sequences: rows }
  } finally {
    await client.end()
  }
}

async function main() {
  const port = Number(process.env.REHEARSAL_PG_PORT)
  const user = process.env.REHEARSAL_PG_USER
  const password = process.env.REHEARSAL_PG_PASSWORD
  assert(Number.isInteger(port) && port > 1024 && port < 65536 && port !== 5432 && user && password,
    'Set REHEARSAL_PG_PORT, REHEARSAL_PG_USER and REHEARSAL_PG_PASSWORD for a disposable loopback cluster')
  const connection = { host: '127.0.0.1', port, user, password, database: 'postgres', connectionTimeoutMillis: 5000 }
  const id = randomBytes(8).toString('hex')
  const source = 'stock_backup_source_' + id
  const target = 'stock_backup_restore_' + id
  const created = []
  const output = path.join(root, '.tmp', 'backups', new Date().toISOString().replace(/[:.]/g, '-') + '-' + id)
  fs.mkdirSync(output, { recursive: true, mode: 0o700 })
  const archive = path.join(output, 'stock-dashboard.dump')
  const pg = (name, args) => {
    const executable = process.env.PG_BIN ? path.join(process.env.PG_BIN, name) : name
    const result = spawnSync(executable, args, {
      env: { ...process.env, PGPASSWORD: password }, windowsHide: true, encoding: 'utf8', timeout: 120000,
    })
    if (result.error || result.status !== 0) throw Error(name + ' failed')
    return result.stdout
  }
  const login = ['--host', connection.host, '--port', String(port), '--username', user, '--no-password']
  const admin = new Client(connection)
  let app
  await admin.connect()
  try {
    for (const database of [source, target]) {
      await admin.query('CREATE DATABASE "' + database + '"')
      created.push(database)
    }
    Object.assign(process.env, { DB_HOST: connection.host, DB_PORT: String(port), DB_USERNAME: user,
      DB_PASSWORD: password, DB_DATABASE: source, DB_SYNCHRONIZE: 'false', NODE_ENV: 'test',
      JWT_SECRET: randomBytes(48).toString('hex') })
    const { AppModule } = backend('./dist/app.module')
    app = await NestFactory.create(AppModule, { logger: false, abortOnError: false })
    await app.init()
    await seed(app.get(DataSource).manager, [50, 100, 200, 100, 500, 100, 200])
    assert.equal(await app.get(DataSource).showMigrations(), false)
    await app.close()
    app = undefined
    const before = await fingerprint({ ...connection, database: source })
    const backupStart = performance.now()
    pg('pg_dump', [...login, '--format=custom', '--no-owner', '--no-privileges', '--file', archive, source])
    const backupMs = performance.now() - backupStart
    assert(pg('pg_restore', ['--list', archive]).includes('TABLE DATA'))
    const restoreStart = performance.now()
    pg('pg_restore', [...login, '--exit-on-error', '--single-transaction', '--no-owner', '--no-privileges', '--dbname', target, archive])
    const restoreMs = performance.now() - restoreStart
    const after = await fingerprint({ ...connection, database: target })
    assert.deepEqual(after, before)
    const sha256 = createHash('sha256').update(fs.readFileSync(archive)).digest('hex')
    fs.writeFileSync(archive + '.sha256', sha256 + '  stock-dashboard.dump\n', { mode: 0o600 })
    console.log(JSON.stringify({ archiveBytes: fs.statSync(archive).size, sha256,
      backupMs: Math.round(backupMs), restoreMs: Math.round(restoreMs),
      tableRows: Object.fromEntries(tables.map(table => [table, after.tables[table].rows])),
      sequences: after.sequences.length, archive }, null, 2))
  } finally {
    if (app) await app.close()
    try {
      for (const database of created) await admin.query('DROP DATABASE "' + database + '" WITH (FORCE)')
    } finally {
      await admin.end()
    }
  }
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
