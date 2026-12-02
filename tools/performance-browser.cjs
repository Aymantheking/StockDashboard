const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createServer, request } = require('node:http')
const { spawn } = require('node:child_process')
const { performance } = require('node:perf_hooks')

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
async function waitFor(check, description) {
  for (let i = 0; i < 200; i++) {
    const answer = await check()
    if (answer) return answer
    await sleep(50)
  }
  throw Error('Browser timed out waiting for ' + description)
}
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' }

module.exports = async function runBrowser({ root, dist, origin, users, credentials, output, sampleCount, censusOnly }) {
  const chromePath = process.env.PERF_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  assert(fs.existsSync(chromePath), 'Set PERF_CHROME to your Chromium executable')
  const policy = Object.fromEntries([...fs.readFileSync(path.join(root, 'frontend/nginx.conf'), 'utf8').matchAll(/add_header ([\w-]+) "([^"]+)" always;/g)].map(match => [match[1], match[2].replace('${CSP_CONNECT_SRC}', "'self'")]))
  const upstream = new URL(origin)
  const server = createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname
    if (pathname.startsWith('/api/')) {
      const proxied = request({ hostname: upstream.hostname, port: upstream.port, path: req.url, method: req.method, headers: req.headers }, reply => {
        res.writeHead(reply.statusCode, reply.headers)
        reply.pipe(res)
      })
      proxied.on('error', () => res.writeHead(502).end())
      req.pipe(proxied)
      return
    }
    const file = path.resolve(dist, '.' + (pathname === '/' ? '/index.html' : pathname))
    if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, { ...policy, 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': pathname.startsWith('/assets/') ? 'public,max-age=31536000,immutable' : 'no-cache' })
    fs.createReadStream(file).pipe(res)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const url = 'http://127.0.0.1:' + server.address().port
  fs.mkdirSync(output, { recursive: true })
  const profile = fs.mkdtempSync(path.join(output, 'chrome-'))
  const chrome = spawn(chromePath, ['--headless=new', '--disable-gpu', '--in-process-gpu', '--no-sandbox', '--no-first-run', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { windowsHide: true, stdio: 'ignore' })
  let socket
  try {
    const port = await waitFor(() => {
      try { return fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split(/\r?\n/)[0] } catch { return null }
    }, 'DevTools port')
    const version = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json()
    socket = new WebSocket(version.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
    let sequence = 0
    const pending = new Map()
    const apiRequests = []
    socket.onmessage = ({ data }) => {
      const { id, error, result, method, params } = JSON.parse(data)
      if (method === 'Network.requestWillBeSent') {
        const pathname = new URL(params.request.url).pathname
        if (pathname.startsWith('/api/')) apiRequests.push(pathname)
      }
      const call = pending.get(id)
      if (call) {
        pending.delete(id)
        clearTimeout(call.timer)
        if (error) call.reject(Error(error.message))
        else call.resolve(result)
      }
    }
    const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
      const id = ++sequence
      const timer = setTimeout(() => { pending.delete(id); reject(Error('CDP timeout: ' + method)) }, 15000)
      pending.set(id, { resolve, reject, timer })
      socket.send(JSON.stringify({ id, method, params, sessionId }))
    })
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
    const call = (method, params) => send(method, params, sessionId)
    await call('Page.enable')
    await call('Network.enable')
    await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false })
    const evaluate = async expression => {
      const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (exceptionDetails) throw Error(exceptionDetails.text)
      return result.value
    }
    async function openDashboard() {
      const previousTimeOrigin = await evaluate('performance.timeOrigin')
      await call('Page.navigate', { url })
      return waitFor(() => evaluate(
        `performance.timeOrigin !== ${previousTimeOrigin} && document.querySelector('[aria-label=Logout]') && document.querySelector('h2') && performance.now()`
      ), 'authenticated dashboard in the new document')
    }
    const navigationButtons = label => `[...document.querySelectorAll('nav button')].filter(button =>
      button.querySelector(':scope > span')?.textContent.trim() === ${JSON.stringify(label)} ||
      button.textContent.trim() === ${JSON.stringify(label)})`
    const feature = async (label, selector) => {
      const start = performance.now()
      assert(await evaluate(`(() => {
        const button = ${navigationButtons(label)}.at(-1)
        button?.click()
        return Boolean(button)
      })()`), label)
      await waitFor(() => evaluate(selector), label)
      return performance.now() - start
    }
    async function measureFeature(label, selector) {
      const firstRequest = apiRequests.length
      const start = await evaluate('performance.now()')
      const milliseconds = await feature(label, selector)
      // Leave time for effects triggered by the newly mounted page to start.
      await sleep(250)
      const modules = await evaluate(`performance.getEntriesByType('resource')
        .filter(entry => entry.startTime >= ${start} && new URL(entry.name).pathname.endsWith('.js'))
        .map(entry => ({ path: new URL(entry.name).pathname, responseMs: entry.responseEnd - ${start}, transferBytes: entry.transferSize }))`)
      return { milliseconds, paths: apiRequests.slice(firstRequest).sort(), modules }
    }
    const pages = [
      'Dashboard', 'Inventory', 'Reservations', 'Requests', 'My Requests', 'Collaborators',
      'Suppliers', 'Purchase', 'Analytics', 'Settings', 'Office Map', 'Workstation Assignments',
      'Meeting Room Reservations', 'My Workspace', 'Workspace Requests',
    ]
    const result = { browser: version.Browser, viewport: [1440, 1100], roles: {}, requestsByPage: {} }
    for (const [index, user] of users.entries()) {
      const script = await call('Page.addScriptToEvaluateOnNewDocument', {
        source: `localStorage.setItem('stockdashboard_token',${JSON.stringify(credentials[index])});
          localStorage.setItem('stockdashboard_user',${JSON.stringify(JSON.stringify(user))});
          localStorage.setItem('stockdashboard_sidebar_collapsed','false');
          window.perfLongTasks=[];window.perfLcp=0;
          new PerformanceObserver(list=>window.perfLongTasks.push(...list.getEntries().map(x=>x.duration))).observe({type:'longtask',buffered:true});
          new PerformanceObserver(list=>{for(const x of list.getEntries())window.perfLcp=x.startTime}).observe({type:'largest-contentful-paint',buffered:true});`,
      })
      const measurements = result.roles[user.role] = []
      if (censusOnly) {
        await openDashboard()
        await sleep(650)
      }
      for (let i = 0; !censusOnly && i < sampleCount; i++) for (const cache of ['cold', 'warm']) {
        if (cache === 'cold') await call('Network.clearBrowserCache')
        const meaningful = await openDashboard()
        await sleep(650)
        const capture = await evaluate(`(() => {
          const entries=performance.getEntriesByType('resource'), api=entries.filter(e=>e.name.includes('/api/'));
          return { lcp:window.perfLcp, blocking:window.perfLongTasks.reduce((n,x)=>n+Math.max(0,x-50),0),
            paths:api.map(e=>new URL(e.name).pathname).sort(), bytes:api.reduce((n,e)=>n+e.decodedBodySize,0),
            js:entries.filter(e=>e.name.endsWith('.js')).map(e=>new URL(e.name).pathname).sort() };
        })()`)
        const inventory = await measureFeature('Inventory', "document.querySelector('h2')?.textContent.trim()==='Inventory'")
        const map = await measureFeature('Office Map', "Boolean(document.querySelector('[data-space-id=WS-001]'))")
        const workspace = await measureFeature('My Workspace', "document.querySelector('#office-title')?.textContent.trim()==='My Workspace'")
        measurements.push({
          cache, meaningful, inventory: inventory.milliseconds, map: map.milliseconds, workspace: workspace.milliseconds,
          inventoryModules: inventory.modules, mapModules: map.modules,
          pagePaths: { inventory: inventory.paths, map: map.paths, workspace: workspace.paths }, ...capture,
        })
        if (index === 0 && i === 0 && cache === 'cold') {
          await feature('Office Map', "Boolean(document.querySelector('[data-space-id=WS-001]'))")
          for (const [name, width, height] of [['desktop', 1440, 1100], ['mobile', 390, 1000]]) {
            await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 })
            await sleep(350)
            const { data } = await call('Page.captureScreenshot', { format: 'png' })
            fs.writeFileSync(path.join(output, 'map-' + name + '.png'), Buffer.from(data, 'base64'))
          }
          await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false })
        }
      }
      const pageRequests = result.requestsByPage[user.role] = {}
      for (const label of pages) {
        if (!await evaluate(`${navigationButtons(label)}.length`)) continue
        const title = label === 'Dashboard' ? 'Dashboard Overview' : label
        const heading = `[...document.querySelectorAll('#office-title, h2')].some(heading => heading.textContent.trim() === ${JSON.stringify(title)})`
        const selector = {
          'Office Map': "Boolean(document.querySelector('[data-space-id=WS-001]'))",
          'Meeting Room Reservations': "Boolean(document.querySelector('.meeting-room-cards .meeting-room-card'))",
        }[label] ?? heading
        pageRequests[label] = (await measureFeature(label, selector)).paths
      }
      await call('Page.removeScriptToEvaluateOnNewDocument', { identifier: script.identifier })
    }
    await send('Browser.close')
    return result
  } finally {
    socket?.close()
    chrome.kill()
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
  }
}
