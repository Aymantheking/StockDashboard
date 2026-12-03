const assert = require('node:assert/strict')
const { createHash, randomBytes } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')
const { performance } = require('node:perf_hooks')
const { gzipSync } = require('node:zlib')
const os = require('node:os')

const root = path.resolve(__dirname, '..')
const frontendDist = path.resolve(process.env.PERF_FRONTEND_DIST || path.join(root, 'frontend/dist'))
const backend = createRequire(path.join(root, 'backend/package.json'))
backend('reflect-metadata')
const { Client } = backend('pg')
const { DataSource } = backend('typeorm')
const { NestFactory } = backend('@nestjs/core')
const jwt = backend('jsonwebtoken')

const sizes = {
  small: [50, 100, 200, 100, 500, 100, 200],
  medium: [300, 1000, 5000, 2000, 10000, 2000, 800],
  large: [1000, 5000, 25000, 10000, 50000, 10000, 1800],
}
const sampleCount = Number(process.env.PERF_SAMPLES || 5)
const requestedEndpoints = process.env.PERF_ENDPOINTS?.split(',')
const writesOnly = process.env.PERF_WRITE_ONLY === '1'
const recipientCount = Number(process.env.PERF_RECIPIENTS || 2)
assert(!(writesOnly && requestedEndpoints), 'Choose either endpoint samples or write waves')
assert(Number.isSafeInteger(recipientCount) && recipientCount >= 2 && recipientCount <= 1000)
const reportDirectory = path.join(root, '.tmp', 'performance')
const label = process.argv[2] || 'run'
assert.match(label, /^[a-zA-Z0-9_-]+$/)
assert(Number.isSafeInteger(sampleCount) && sampleCount >= 3 && sampleCount <= 100)

function assetSizes() {
  const assets = path.join(frontendDist, 'assets')
  const html = fs.readFileSync(path.join(frontendDist, 'index.html'), 'utf8')
  const initial = new Set([...html.matchAll(/(?:src|href)="[^"]*\/assets\/([^"]+\.js)"/g)].map(match => match[1]))
  const files = fs.readdirSync(assets).map(name => {
    const bytes = fs.readFileSync(path.join(assets, name))
    return { name, raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length, initial: initial.has(name) }
  })
  const sum = selected => ({ raw: selected.reduce((n, f) => n + f.raw, 0), gzip: selected.reduce((n, f) => n + f.gzip, 0) })
  return { files, entry: sum(files.filter(f => f.initial)), javascript: sum(files.filter(f => f.name.endsWith('.js'))), css: sum(files.filter(f => f.name.endsWith('.css'))) }
}

async function seed(db, [employees, parts, requests, purchases, notices, assignments, meetings]) {
  const users = await db.query(`
    INSERT INTO users (name,email,"passwordHash",role,division,user_group,"managedDivision")
    VALUES ('Perf Admin','perf-admin@example.test','fixture','Admin','Admin','Group 1',null),
           ('Perf Manager','perf-manager@example.test','fixture','Inventory Manager','Division 1','Group 1','Division 1'),
           ('Perf Member','perf-member@example.test','fixture','Collaborator','Division 1','Group 1',null),
           ('Perf Viewer','perf-viewer@example.test','fixture','Viewer','Division 2','Group 1',null)
    RETURNING id,name,email,role,division,"managedDivision"
  `)
  const [admin, manager, member] = users
  const employeeIds = (await db.query(`
    INSERT INTO collaborators (name,email,division,collaborator_group,role,"responsibleManagerId")
    SELECT 'Perf Employee '||lpad(i::text,4,'0'), CASE WHEN i=1 THEN $2 ELSE 'perf-employee-'||i||'@example.test' END,
      ('Division '||((i-1)%4+1))::collaborators_division_enum,
      ('Group '||((i-1)%4+1))::collaborators_collaborator_group_enum,'Engineer',
      CASE WHEN i%4=1 THEN $3::integer ELSE null END
    FROM generate_series(1,$1::integer) i RETURNING id
  `, [employees, member.email, manager.id])).map(row => row.id)
  const partIds = (await db.query(`
    INSERT INTO parts (name,category,"assignedDivision","totalQuantity","availableQuantity",quantity,location,reference,"imageData",status)
    SELECT 'Perf Part '||i,CASE WHEN i%2=0 THEN 'Tools' ELSE 'Sensors' END,
      CASE WHEN i%3=0 THEN NULL ELSE 'Division '||((i-1)%4+1) END,
      i%20+1,i%20+1,i%20+1,'Office','PERF-'||i,
      CASE WHEN i%10=0 THEN 'data:image/svg+xml;base64,'||encode(convert_to('<svg xmlns="http://www.w3.org/2000/svg"><desc>'||repeat('x',8192)||'</desc></svg>','UTF8'),'base64') ELSE '' END,
      'Available' FROM generate_series(1,$1::integer) i RETURNING id
  `, [parts])).map(row => row.id)
  const requestIds = (await db.query(`
    INSERT INTO part_requests ("collaboratorId","partId",quantity,"requestType",reason,"expectedReturnDate",status)
    SELECT ($2::int[])[(i-1)%cardinality($2::int[])+1],($3::int[])[(i-1)%cardinality($3::int[])+1],1,'Borrow','Synthetic request','2099-01-01',
      CASE WHEN i%2=0 THEN 'Pending'::part_requests_status_enum ELSE 'Returned'::part_requests_status_enum END
    FROM generate_series(1,$1::integer) i RETURNING id
  `, [requests, employeeIds, partIds])).map(row => row.id)
  await db.query(`
    INSERT INTO purchases ("itemName",category,quantity,reason,status,"requestedById",division,"unitPrice","totalPrice","receivedDate")
    SELECT 'Perf Purchase '||i,'Tools',2,'Synthetic purchase',CASE WHEN i%2=0 THEN 'Received'::purchases_status_enum ELSE 'Approved'::purchases_status_enum END,
      $2,('Division '||((i-1)%4+1))::purchases_division_enum,1.25,2.5,CASE WHEN i%2=0 THEN '2026-01-01'::date ELSE null END
    FROM generate_series(1,$1::integer) i
  `, [purchases, admin.id])
  const otherRecipients = recipientCount > 2 ? await db.query(`
    INSERT INTO users (name,email,"passwordHash",role,division,user_group)
    SELECT 'Perf Recipient '||i,'perf-employee-'||i||'@example.test','fixture','Collaborator',
      ('Division '||((i-1)%4+1))::users_division_enum,'Group 1'
    FROM generate_series(2,$1::integer) i RETURNING id
  `, [recipientCount - 1]) : []
  const recipientIds = [admin.id, manager.id, ...otherRecipients.map(row => row.id)]
  await db.query(`
    INSERT INTO notifications ("recipientUserId",title,message,type,"targetPage","targetSection","targetId","isRead","isActionable","createdAt")
    SELECT ($2::int[])[i%cardinality($2::int[])+1],'Perf Notice '||i,'Synthetic message','PartRequestCreated','Requests','PartRequests',
      ($3::int[])[(i-1)%cardinality($3::int[])+1],i%3=0,i%3<>0,TIMESTAMP '2026-01-01'+i*INTERVAL '1 second'
    FROM generate_series(1,$1::integer) i
  `, [notices, recipientIds, requestIds])
  await db.query(`
    INSERT INTO workspace_assignments ("employeeId","workspaceId",mode,"startDate","endDate",cancelled,"createdBy")
    SELECT ($2::int[])[(i-1)%cardinality($2::int[])+1],'WS-'||lpad(((i-1)%80+1)::text,3,'0'),'FULL_ONSITE',
      DATE '2000-01-01'+i,DATE '2000-01-01'+i,false,$3 FROM generate_series(1,$1::integer) i
  `, [assignments, employeeIds, admin.id])
  await db.query(`
    INSERT INTO meeting_room_reservations ("roomId","employeeId","requesterUserId",title,participants,date,"startTime","endTime","startAt","endAt",status)
    SELECT 'S.R2',$2,$3,'Perf Booking '||i,2,DATE '2000-01-01'+i/27,
      to_char(TIME '06:00'+i%27*INTERVAL '30 minutes','HH24:MI'),to_char(TIME '06:30'+i%27*INTERVAL '30 minutes','HH24:MI'),
      ((DATE '2000-01-01'+i/27)+TIME '06:00'+i%27*INTERVAL '30 minutes') AT TIME ZONE 'Africa/Casablanca',
      ((DATE '2000-01-01'+i/27)+TIME '06:30'+i%27*INTERVAL '30 minutes') AT TIME ZONE 'Africa/Casablanca',
      CASE WHEN i%3=0 THEN 'APPROVED' ELSE 'PENDING' END FROM generate_series(1,$1::integer) i
  `, [meetings, employeeIds[0], member.id])
  await db.query('ANALYZE')
  return users
}

function percentile(values, quantile) {
  const sorted = [...values].sort((a, b) => a - b)
  return Number(sorted[Math.ceil(sorted.length * quantile) - 1].toFixed(2))
}

function digest(text, from, to) {
  const data = JSON.parse(text)
  return hash(JSON.stringify(data, (key, value) => {
    if (!['createdAt', 'updatedAt'].includes(key) || typeof value !== 'string') return value
    const timestamp = Date.parse(value)
    return timestamp >= from && timestamp <= to ? '<fixture-time>' : value
  }))
}
function hash(text) { return createHash('sha256').update(text).digest('hex') }

async function main() {
  const port = Number(process.env.PERF_PG_PORT)
  const username = process.env.PERF_PG_USER
  const password = process.env.PERF_PG_PASSWORD
  assert(Number.isInteger(port) && port > 1024 && port !== 5432 && username && password,
    'Set PERF_PG_PORT, PERF_PG_USER and PERF_PG_PASSWORD for a disposable loopback PostgreSQL cluster')
  fs.mkdirSync(reportDirectory, { recursive: true })
  const connection = { host: '127.0.0.1', port, user: username, password, database: 'postgres', connectionTimeoutMillis: 5000 }
  const control = new Client(connection)
  await control.connect()
  const [{ version }] = (await control.query('SELECT version()')).rows
  const measurements = { environment: { node: process.version, postgres: version, cpu: os.cpus()[0].model, cores: os.cpus().length, memory: os.totalmem(), platform: os.platform(), samples: sampleCount }, bundle: assetSizes(), datasets: {} }
  const query = Client.prototype.query
  let active
  Client.prototype.query = function (...args) {
    const meter = active
    const start = performance.now()
    const result = query.apply(this, args)
    if (!meter || !result || typeof result.finally !== 'function') return result
    meter.count++
    const statement = args[0]
    if (meter.readStatements && typeof statement === 'string' && /^SELECT\b/i.test(statement) &&
        !statement.includes('pg_advisory_xact_lock') && !meter.readStatements.has(statement)) {
      meter.readStatements.set(statement, args[1] ?? [])
    }
    return result.finally(() => {
      const elapsed = performance.now() - start
      meter.milliseconds += elapsed
      if (meter.locks && String(args[0]).includes('pg_advisory_xact_lock')) meter.locks.push(elapsed)
      if (meter.locks && /INSERT INTO "notifications"/i.test(String(args[0]))) meter.notificationInserts++
      if (meter.transactions && statement === 'START TRANSACTION') meter.transactionStarts.set(this, start)
      if (meter.transactions && statement === 'COMMIT' && meter.transactionStarts.has(this)) {
        meter.transactions.push(performance.now() - meter.transactionStarts.get(this))
        meter.transactionStarts.delete(this)
      }
    })
  }
  try {
    // Nest's validated configuration is loaded once per process.
    const selectedSizes = [process.env.PERF_SIZE || 'small']
    for (const size of selectedSizes) {
      assert(Object.hasOwn(sizes, size))
      const database = 'stock_perf_' + randomBytes(8).toString('hex')
      const fixtureStart = Date.now()
      await control.query('CREATE DATABASE ' + database)
      let app
      try {
        const secret = randomBytes(48).toString('hex')
        Object.assign(process.env, { DB_HOST: connection.host, DB_PORT: String(port), DB_USERNAME: username, DB_PASSWORD: password, DB_DATABASE: database, DB_SYNCHRONIZE: 'false', NODE_ENV: 'test', JWT_SECRET: secret })
        const { AppModule } = backend('./dist/app.module')
        app = await NestFactory.create(AppModule, { logger: false, abortOnError: false })
        app.setGlobalPrefix('api')
        await app.listen(0, '127.0.0.1')
        const db = app.get(DataSource).manager
        const counts = [...sizes[size]]
        if (process.env.PERF_MEETING_COUNT !== undefined) {
          const count = Number(process.env.PERF_MEETING_COUNT)
          assert(Number.isSafeInteger(count) && count > 0 && count <= 25000)
          counts[6] = count
        }
        const users = await seed(db, counts)
        const fixtureEnd = Date.now()
        const endpoints = [
          ['manager-employees', 1, '/office/employees'],
          ['manager-assignments', 1, '/office/assignments'],
          ['admin-meetings', 0, '/office/meeting-room-requests'],
          ['admin-calendar', 0, '/office/meeting-rooms/S.R2/availability?date=2000-01-02'],
          ['manager-calendar', 1, '/office/meeting-rooms/S.R2/availability?date=2000-01-02'],
          ['admin-analytics', 0, '/analytics/summary'],
          ['manager-analytics', 1, '/analytics/summary'],
          ['admin-notifications', 0, '/notifications/summary'],
          ['manager-notifications', 1, '/notifications/summary'],
          ['viewer-notifications', 3, '/notifications/summary'],
          ['admin-inventory', 0, '/parts'],
        ]
        const origin = await app.getUrl()
        const credentials = users.map(user => jwt.sign({ id: user.id }, secret, { expiresIn: '30m' }))
        const result = measurements.datasets[size] = { counts, recipientCount, endpoints: {}, plan: {}, indexes: [] }
        const statements = new Map()
        async function request(who, apiPath) {
          const response = await fetch(origin + '/api' + apiPath, { headers: { Authorization: 'Bearer ' + credentials[who] } })
          assert.equal(response.status, 200, apiPath)
          return response.text()
        }
        for (const key of requestedEndpoints ?? []) {
          assert(endpoints.some(([name]) => name === key), 'Unknown benchmark endpoint: ' + key)
        }
        for (const [key, who, endpoint] of endpoints) {
          if (writesOnly || (requestedEndpoints && !requestedEndpoints.includes(key))) continue
          const samples = []
          const readStatements = new Map()
          statements.set(key, readStatements)
          active = { count: 0, milliseconds: 0, readStatements }
          try {
            await request(who, endpoint)
          } finally {
            active = undefined
          }
          let sampleBody
          const cpu = process.cpuUsage()
          const heap = process.memoryUsage()
          for (let i = 0; i < sampleCount; i++) {
            const start = performance.now()
            active = { count: 0, milliseconds: 0 }
            try {
              sampleBody = await request(who, endpoint)
              samples.push({ latency: performance.now() - start, queries: active.count, sqlMs: active.milliseconds })
            } finally {
              active = undefined
            }
          }
          const elapsedCpu = process.cpuUsage(cpu)
          const latencyMs = samples.map(sample => sample.latency)
          result.endpoints[key] = {
            medianMs: percentile(latencyMs, 0.5), p95Ms: percentile(latencyMs, 0.95),
            minMs: Math.min(...latencyMs), maxMs: Math.max(...latencyMs), latencyMs,
            queries: percentile(samples.map(s => s.queries), 0.5), sqlMs: percentile(samples.map(s => s.sqlMs), 0.5),
            bytes: Buffer.byteLength(sampleBody), digest: digest(sampleBody, fixtureStart, fixtureEnd), cpuMs: (elapsedCpu.user + elapsedCpu.system) / 1000,
            heapDelta: process.memoryUsage().heapUsed - heap.heapUsed, rss: process.memoryUsage().rss,
          }
          process.stdout.write(size + ' ' + key + ' ' + JSON.stringify(result.endpoints[key]) + '\n')
        }
        async function collectEndpointPlans() {
          result.indexes = await db.query("SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY tablename,indexname")
          result.plan.endpointReads = {}
          for (const [key, reads] of statements) {
            const plans = result.plan.endpointReads[key] = []
            for (const [statement, parameters] of reads) {
              const plan = await db.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ' + statement, parameters)
              plans.push({ statement, plan: plan[0]['QUERY PLAN'] })
            }
          }
        }
        if (requestedEndpoints) {
          if (process.env.PERF_EXPLAIN === '1') await collectEndpointPlans()
          fs.writeFileSync(path.join(reportDirectory, label + '.json'), JSON.stringify(measurements, null, 2))
          continue
        }
        if (!writesOnly) {
          const concurrentStart = performance.now()
          await Promise.all(Array.from({ length: 12 }, () => request(1, '/notifications/summary')))
          result.concurrentReadsPerSecond = 12000 / (performance.now() - concurrentStart)
        }
        const stock = await db.query(`
          SELECT p.id, e.id AS "employeeId" FROM parts p
          CROSS JOIN LATERAL (
            SELECT id FROM collaborators WHERE email LIKE 'perf-%@example.test'
              AND (p."assignedDivision" IS NULL OR division::text = p."assignedDivision") ORDER BY id LIMIT 1
          ) e WHERE p.reference LIKE 'PERF-%' ORDER BY p.id LIMIT 8
        `)
        async function write(who, method, endpoint, body, status) {
          const response = await fetch(origin + '/api' + endpoint, {
            method, headers: { Authorization: 'Bearer ' + credentials[who], 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          })
          const payload = await response.json()
          assert.equal(response.status, status, endpoint + ': ' + JSON.stringify(payload))
          return payload
        }
        async function measureWrites(fixtures, operation) {
          const meter = {
            count: 0, milliseconds: 0, locks: [], notificationInserts: 0,
            transactions: [], transactionStarts: new WeakMap(),
          }
          const latencyMs = []
          const start = performance.now()
          active = meter
          try {
            // Drain the entire batch before surfacing a failure or closing the fixture DB.
            const operations = fixtures.map(async (fixture, index) => {
              const startedAt = performance.now()
              await operation(fixture, index)
              latencyMs.push(performance.now() - startedAt)
            })
            for (const outcome of await Promise.allSettled(operations)) {
              if (outcome.status === 'rejected') throw outcome.reason
            }
          } finally {
            active = undefined
          }
          assert.equal(meter.locks.length, fixtures.length)
          assert.equal(meter.transactions.length, fixtures.length)
          return {
            perSecond: fixtures.length * 1000 / (performance.now() - start),
            lockMs: { median: percentile(meter.locks, 0.5), p95: percentile(meter.locks, 0.95), samples: meter.locks.length },
            notificationInserts: meter.notificationInserts,
            queries: meter.count, latencyMs, transactionMs: meter.transactions, advisoryLockMs: meter.locks,
          }
        }
        const inventory = await measureWrites(stock, ({ id, employeeId }) => write(0, 'POST', '/requests', {
          collaboratorId: employeeId, partId: id, quantity: 1, requestType: 'Borrow',
          reason: 'Benchmark lock contention', startDate: '2099-01-01', dueDate: '2099-01-02',
        }, 201))
        result.concurrentRequestsPerSecond = inventory.perSecond
        result.inventoryLockMs = inventory.lockMs
        if (!writesOnly) await collectEndpointPlans()
        result.plan.notifications = await db.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT * FROM notifications WHERE "recipientUserId"=$1 ORDER BY "isRead" ASC,"createdAt" DESC', [users[0].id])
        result.plan.meetings = await db.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT * FROM meeting_room_reservations WHERE date=$1 AND "roomId"=$2', ['2000-01-02', 'S.R2'])
        if (size === 'small' && ['1', 'census'].includes(process.env.PERF_BROWSER)) {
          result.browser = await require('./performance-browser.cjs')({
            root, dist: frontendDist, origin, users, credentials, output: path.join(reportDirectory, label), sampleCount,
            censusOnly: process.env.PERF_BROWSER === 'census',
          })
        }

        const receipts = await db.query(`
          INSERT INTO purchases ("itemName", category, reference, quantity, reason, status,
            "requestedById", "sourcePartId", division, "supplierName", "supplierContact",
            "unitPrice", "totalPrice", "expectedArrivalDate")
          SELECT name, category, reference, 1, 'Synthetic receipt', 'In Transit', $2, id,
            COALESCE("assignedDivision", 'Admin')::purchases_division_enum, 'Fixture supplier',
            'Fixture contact', 1, 1, DATE '2099-01-01'
          FROM parts WHERE id = ANY($1::int[]) ORDER BY id RETURNING id
        `, [stock.map(part => part.id), users[1].id])
        const officeEmployees = await db.query("SELECT id FROM collaborators WHERE email LIKE 'perf-%@example.test' ORDER BY id LIMIT 8")
        const bookings = []
        for (const [index] of officeEmployees.entries()) {
          bookings.push(await write(2, 'POST', '/office/meeting-room-requests', {
            roomId: 'S.R2', title: 'Synthetic approval ' + index, participants: 2,
            date: '2099-01-' + String(index + 10), startTime: '10:00', endTime: '11:00',
          }, 201))
        }
        result.concurrentWrites = {
          inventory,
          receipts: await measureWrites(receipts, ({ id }) => write(0, 'PUT', '/purchases/' + id + '/receive', {}, 200)),
          workspace: await measureWrites(officeEmployees, ({ id }, index) => write(0, 'POST', '/office/assignments', {
            employeeId: id, workspaceId: 'WS-' + String(index + 1).padStart(3, '0'),
            mode: 'FULL_ONSITE', startDate: '2099-01-01', endDate: '2099-01-02',
          }, 201)),
          meeting: await measureWrites(bookings, ({ id }) => write(1, 'POST', '/office/meeting-room-requests/' + id + '/approve', {}, 201)),
        }
        fs.writeFileSync(path.join(reportDirectory, label + '.json'), JSON.stringify(measurements, null, 2))
      } finally {
        if (app) await app.close()
        assert.match(database, /^stock_perf_[a-f0-9]{16}$/)
        await control.query('DROP DATABASE "' + database + '" WITH (FORCE)')
      }
    }
  } finally {
    Client.prototype.query = query
    await control.end()
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}

module.exports = { seed }
