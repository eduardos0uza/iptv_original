const path = require('path')
const express = require('express')
const sqlite3 = require('sqlite3').verbose()
const jwt = require('jsonwebtoken')
const bcrypt = require('bcryptjs')
const cors = require('cors')
const helmet = require('helmet')
const rateLimit = require('express-rate-limit')

const app = express()
const PORT = process.env.PORT || 3000
const JWT_SECRET = process.env.JWT_SECRET
const DEFAULT_TZ = process.env.TZ || 'America/Sao_Paulo'
const DT_FORMAT = process.env.DT_FORMAT || 'DD/MM/YYYY HH:mm'
const isDateStr = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
const dayInTZ = (s) => {
  try {
    const d = new Date(s)
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: DEFAULT_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d)
    const get = (t) => parts.find(p => p.type === t)?.value || ''
    return `${get('year')}-${get('month')}-${get('day')}`
  } catch { return String(s).slice(0, 10) }
}
if (!JWT_SECRET) {
  console.error('JWT_SECRET não definido')
  process.exit(1)
}

const fs = require('fs')
const dataDir = path.join(__dirname, '..', 'data')
try { fs.mkdirSync(dataDir, { recursive: true }) } catch {}
const dbPath = path.join(dataDir, 'app.db')
const assetsJsDir = path.join(__dirname, '..', 'assets', 'js')
try { fs.mkdirSync(assetsJsDir, { recursive: true }) } catch {}
const pkg = require(path.join(__dirname, '..', 'package.json'))
const chartVer = (pkg.dependencies && pkg.dependencies['chart.js']) || '4.4.0'
const distDir = path.join(__dirname, '..', 'node_modules', 'chart.js', 'dist')
const distMin = path.join(distDir, 'chart.umd.min.js')
const distNorm = path.join(distDir, 'chart.umd.js')
try { fs.copyFileSync(distNorm, path.join(assetsJsDir, 'chart.umd.js')) } catch {}
try {
  const target = path.join(assetsJsDir, `chart.umd.v${chartVer}.min.js`)
  if (fs.existsSync(distMin)) { fs.copyFileSync(distMin, target) } else { fs.copyFileSync(distNorm, target) }
} catch {}
const db = new sqlite3.Database(dbPath)
db.serialize(() => {
  db.run(
    'CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT "admin", created_at DATETIME DEFAULT CURRENT_TIMESTAMP)'
  )
  db.run('ALTER TABLE users ADD COLUMN username TEXT', () => {})
  db.run('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username)', () => {})
  db.run(
    'CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, button_id TEXT, page_url TEXT, campaign TEXT, extra_data TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)'
  )
  db.run(
    'CREATE TABLE IF NOT EXISTS clients (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, email TEXT, phone TEXT, plan TEXT, purchase_date DATETIME, status TEXT, notes TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP)'
  )
  db.run('ALTER TABLE users ADD COLUMN purchase_date DATETIME', () => {})
  db.run('UPDATE users SET username = CASE WHEN (username IS NULL OR username = "") THEN CASE WHEN INSTR(email, "@") > 0 THEN SUBSTR(email, 1, INSTR(email, "@") - 1) ELSE email END ELSE username END', () => {})
  db.run('ALTER TABLE events ADD COLUMN action_code TEXT', function () {})
  db.run('ALTER TABLE events ADD COLUMN purchase_date TEXT', function () {})
  db.run('ALTER TABLE events ADD COLUMN clicked_user_id TEXT', function () {})
  db.run('ALTER TABLE clients ADD COLUMN next_charge_date DATETIME', function () {})
  db.run(
    'CREATE TABLE IF NOT EXISTS purchases (id INTEGER PRIMARY KEY AUTOINCREMENT, client_id INTEGER, amount REAL, currency TEXT DEFAULT "BRL", status TEXT, purchase_date DATETIME, next_charge_date DATETIME, campaign TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(client_id) REFERENCES clients(id))'
  )
})

app.use(helmet())
app.use(cors())
app.use(express.json({ limit: '1mb' }))
app.use(express.urlencoded({ extended: true }))

const trackLimiter = rateLimit({ windowMs: 60 * 1000, max: 300 })

const generateToken = (user) => {
  return jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET, { expiresIn: '12h' })
}

const authMiddleware = (req, res, next) => {
  const hdr = req.headers.authorization || ''
  const parts = hdr.split(' ')
  if (parts.length !== 2 || parts[0] !== 'Bearer') return res.status(401).json({ error: 'unauthorized' })
  try {
    const payload = jwt.verify(parts[1], JWT_SECRET)
    req.user = payload
    next()
  } catch (e) {
    res.status(401).json({ error: 'invalid_token' })
  }
}

const adminOnly = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') return res.status(403).json({ error: 'forbidden' })
  next()
}

app.get('/api/auth/status', (req, res) => {
  db.get('SELECT COUNT(1) as c FROM users', (err, row) => {
    if (err) return res.status(500).json({ error: 'db_error' })
    res.json({ hasUser: row.c > 0 })
  })
})

app.get('/api/config', (req, res) => {
  res.json({ timezone: DEFAULT_TZ, format: DT_FORMAT })
})

app.get('/api/auth/me', authMiddleware, (req, res) => {
  db.get('SELECT id, username, email, role, created_at FROM users WHERE id = ?', [req.user.sub], (err, row) => {
    if (err) return res.status(500).json({ error: 'db_error' })
    if (!row) return res.status(404).json({ error: 'not_found' })
    res.json({ user: row })
  })
})

app.post('/api/auth/register', (req, res) => {
  const { username, email = null, password } = req.body || {}
  if (!username || !password) return res.status(400).json({ error: 'missing_fields' })
  db.get('SELECT COUNT(1) as c FROM users', async (err, row) => {
    if (err) return res.status(500).json({ error: 'db_error' })
    if (row.c > 0) return res.status(403).json({ error: 'forbidden' })
    try {
      const hash = await bcrypt.hash(password, 10)
      const emailNorm = email || (username + '@local')
      db.run('INSERT INTO users(username, email, password_hash, role) VALUES(?,?,?,?)', [username, emailNorm, hash, 'admin'], function (e) {
        if (e) return res.status(500).json({ error: 'db_error' })
        res.json({ ok: true })
      })
    } catch (e) {
      res.status(500).json({ error: 'hash_error' })
    }
  })
})

app.get('/api/users', authMiddleware, adminOnly, (req, res) => {
  db.all('SELECT id, username, email, role, purchase_date, created_at FROM users ORDER BY created_at DESC', [], (err, rows) => {
    if (err) return res.status(500).json({ error: 'db_error' })
    res.json({ items: rows })
  })
})

app.post('/api/users', authMiddleware, adminOnly, (req, res) => {
  const { username, email = null, password, role = 'admin', purchase_date = null } = req.body || {}
  if (!username || !password) return res.status(400).json({ error: 'missing_fields' })
  if (!['admin', 'viewer'].includes(role)) return res.status(400).json({ error: 'invalid_role' })
  db.get('SELECT id FROM users WHERE username = ?', [username], async (err, existingUser) => {
    if (err) return res.status(500).json({ error: 'db_error' })
    if (existingUser) return res.status(409).json({ error: 'username_taken' })
    if (email) {
      const row = await new Promise((resolve, reject) => {
        db.get('SELECT id FROM users WHERE email = ?', [email], (e2, ex) => { if (e2) reject(e2); else resolve(ex) })
      }).catch(() => null)
      if (row) return res.status(409).json({ error: 'email_taken' })
    }
    try {
      const hash = await bcrypt.hash(password, 10)
      const emailNorm = email || (username + '@local')
      db.run('INSERT INTO users(username, email, password_hash, role, purchase_date) VALUES(?,?,?,?,?)', [username, emailNorm, hash, role, purchase_date], function (e) {
        if (e) return res.status(500).json({ error: 'db_error' })
        res.json({ id: this.lastID, username, email: emailNorm, role, purchase_date })
      })
    } catch (e) {
      res.status(500).json({ error: 'hash_error' })
    }
  })
})

app.delete('/api/users/:id', authMiddleware, adminOnly, (req, res) => {
  const id = parseInt(req.params.id, 10)
  if (!id) return res.status(400).json({ error: 'invalid_id' })
  if (id === req.user.sub) return res.status(400).json({ error: 'cannot_delete_self' })
  db.get('SELECT role FROM users WHERE id = ?', [id], (err, row) => {
    if (err) return res.status(500).json({ error: 'db_error' })
    if (!row) return res.status(404).json({ error: 'not_found' })
    db.run('DELETE FROM users WHERE id = ?', [id], function (e) {
      if (e) return res.status(500).json({ error: 'db_error' })
      res.json({ ok: true })
    })
  })
})

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {}
  if (!username || !password) return res.status(400).json({ error: 'missing_fields' })
  db.get('SELECT * FROM users WHERE username = ?', [username], async (err, user) => {
    if (err) return res.status(500).json({ error: 'db_error' })
    if (!user) return res.status(401).json({ error: 'invalid_credentials' })
    const ok = await bcrypt.compare(password, user.password_hash)
    if (!ok) return res.status(401).json({ error: 'invalid_credentials' })
    const token = generateToken(user)
    res.json({ token, user: { id: user.id, username: user.username, role: user.role } })
  })
})

app.post('/api/events/track', trackLimiter, (req, res) => {
  const body = req.body || {}
  const button_id = body.button_id || null
  const page_url = body.page_url || null
  const campaign = body.campaign || null
  const action_code = body.action_code || null
  const purchase_date = body.purchase_date || null
  const clicked_user_id = body.clicked_user_id || body.user_id || null
  const extra = { ...body }
  delete extra.button_id
  delete extra.page_url
  delete extra.campaign
  delete extra.action_code
  delete extra.purchase_date
  const extra_data = JSON.stringify(extra)
  db.run(
    'INSERT INTO events(button_id, page_url, campaign, extra_data, action_code, purchase_date, clicked_user_id) VALUES(?,?,?,?,?,?,?)',
    [button_id, page_url, campaign, extra_data, action_code, purchase_date, clicked_user_id],
    function (err) {
      if (err) return res.status(500).json({ error: 'db_error' })
      const ev = { id: this.lastID, button_id, page_url, campaign, action_code, clicked_user_id, created_at: new Date().toISOString() }
      res.json({ ok: true })
      broadcastAdmin('event', ev)
    }
  )
})

app.get('/api/events', authMiddleware, (req, res) => {
  const { page = 1, limit = 50, button_id, page_url, campaign, action_code, purchase_date, clicked_user_id, from, to } = req.query
  const lim = Math.min(parseInt(limit, 10) || 50, 200)
  const offset = (Math.max(parseInt(page, 10) || 1, 1) - 1) * lim
  const where = []
  const params = []
  if (button_id) { where.push('button_id = ?'); params.push(button_id) }
  if (page_url) { where.push('page_url = ?'); params.push(page_url) }
  if (campaign) { where.push('campaign = ?'); params.push(campaign) }
  if (action_code) { where.push('action_code = ?'); params.push(action_code) }
  if (purchase_date) { where.push('purchase_date = ?'); params.push(purchase_date) }
  if (clicked_user_id) { where.push('clicked_user_id = ?'); params.push(clicked_user_id) }
  if (from) { where.push('datetime(created_at) >= datetime(?)'); params.push(from) }
  if (to) { where.push('datetime(created_at) <= datetime(?)'); params.push(to) }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : ''
  db.all(
    `SELECT id, button_id, page_url, campaign, action_code, purchase_date, clicked_user_id, extra_data, created_at FROM events ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    [...params, lim, offset],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'db_error' })
      db.get(
        `SELECT COUNT(1) as c FROM events ${whereSql}`,
        params,
        (e2, countRow) => {
          if (e2) return res.status(500).json({ error: 'db_error' })
          res.json({ items: rows.map(r => ({ ...r, extra_data: r.extra_data ? JSON.parse(r.extra_data) : {} })), total: countRow.c, page: parseInt(page, 10) || 1, limit: lim })
        }
      )
    }
  )
})

app.get('/api/events/export', authMiddleware, (req, res) => {
  const { button_id, page_url, campaign, action_code, purchase_date, clicked_user_id, from, to } = req.query
  const where = []
  const params = []
  if (button_id) { where.push('button_id = ?'); params.push(button_id) }
  if (page_url) { where.push('page_url = ?'); params.push(page_url) }
  if (campaign) { where.push('campaign = ?'); params.push(campaign) }
  if (action_code) { where.push('action_code = ?'); params.push(action_code) }
  if (purchase_date) { where.push('purchase_date = ?'); params.push(purchase_date) }
  if (clicked_user_id) { where.push('clicked_user_id = ?'); params.push(clicked_user_id) }
  if (from) { where.push('datetime(created_at) >= datetime(?)'); params.push(from) }
  if (to) { where.push('datetime(created_at) <= datetime(?)'); params.push(to) }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : ''
  db.all(
    `SELECT id, button_id, page_url, campaign, action_code, purchase_date, clicked_user_id, extra_data, created_at FROM events ${whereSql} ORDER BY created_at DESC`,
    params,
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'db_error' })
      res.setHeader('Content-Type', 'text/csv; charset=utf-8')
      const fname = `events_${from||'all'}_${to||'all'}_${page_url||'all'}_${button_id||'all'}_${campaign||'all'}_${clicked_user_id||'all'}`.replace(/\s+/g,'_')+`.csv`
      res.setHeader('Content-Disposition', `attachment; filename="${fname}"`)
      const header = 'id,button_id,page_url,campaign,action_code,purchase_date,clicked_user_id,created_at,extra_data\n'
      const csv = rows.map(r => {
        const esc = (v) => {
          const s = v == null ? '' : String(v)
          return '"' + s.replace(/"/g, '""') + '"'
        }
        return [r.id, esc(r.button_id), esc(r.page_url), esc(r.campaign), esc(r.action_code), esc(r.purchase_date), esc(r.clicked_user_id), esc(r.created_at), esc(r.extra_data || '{}')].join(',')
      }).join('\n')
      res.send(header + csv)
    }
  )
})

app.get('/api/stats/buttons', authMiddleware, (req, res) => {
  db.all('SELECT button_id, COUNT(1) as count FROM events GROUP BY button_id ORDER BY count DESC LIMIT 100', [], (err, rows) => {
    if (err) return res.status(500).json({ error: 'db_error' })
    res.json({ items: rows })
  })
})

app.get('/api/stats/pages', authMiddleware, (req, res) => {
  db.all('SELECT page_url, COUNT(1) as count FROM events GROUP BY page_url ORDER BY count DESC LIMIT 100', [], (err, rows) => {
    if (err) return res.status(500).json({ error: 'db_error' })
    res.json({ items: rows })
  })
})

app.get('/api/stats/products', authMiddleware, (req, res) => {
  const { from, to } = req.query
  const where = ['purchase_date IS NOT NULL']
  const params = []
  if (from) { where.push('datetime(purchase_date) >= datetime(?)'); params.push(from) }
  if (to) { where.push('datetime(purchase_date) <= datetime(?)'); params.push(to) }
  const whereSql = 'WHERE ' + where.join(' AND ')
  db.all(`SELECT plan, COUNT(1) as count FROM clients ${whereSql} GROUP BY plan ORDER BY count DESC`, params, (err, rows) => {
    if (err) return res.status(500).json({ error: 'db_error' })
    res.json({ items: rows })
  })
})

app.get('/api/stats/daily', authMiddleware, (req, res) => {
  const { from, to } = req.query || {}
  const where = []
  const params = []
  if (from && isDateStr(from)) { where.push('datetime(created_at) >= datetime(?)'); params.push(from) }
  if (to && isDateStr(to)) { where.push('datetime(created_at) <= datetime(?)'); params.push(to) }
  const w = where.length ? ('WHERE ' + where.join(' AND ')) : ''
  db.all(`SELECT created_at FROM events ${w} ORDER BY created_at DESC LIMIT 5000`, params, (err, rows) => {
    if (err) return res.status(500).json({ error: 'db_error' })
    const map = {}
    rows.forEach(r => { const k = dayInTZ(r.created_at); map[k] = (map[k] || 0) + 1 })
    const items = Object.entries(map).map(([day, count]) => ({ day, count })).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 60)
    res.json({ items })
  })
})

app.get('/api/stats/kpis', authMiddleware, (req, res) => {
  const { from, to } = req.query
  const where = []
  const params = []
  if (from) { where.push('datetime(created_at) >= datetime(?)'); params.push(from) }
  if (to) { where.push('datetime(created_at) <= datetime(?)'); params.push(to) }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : ''
  db.get(`SELECT COUNT(1) as total FROM events ${whereSql}`, params, (err, totalRow) => {
    if (err) return res.status(500).json({ error: 'db_error' })
    db.get(`SELECT COUNT(1) as whatsapp FROM events ${whereSql} AND (page_url LIKE '%api.whatsapp.com%' OR button_id LIKE 'whatsapp%')`, params, (e2, waRow) => {
      if (e2) return res.status(500).json({ error: 'db_error' })
      db.get(`SELECT COUNT(DISTINCT page_url) as pages FROM events ${whereSql}`, params, (e3, pagesRow) => {
        if (e3) return res.status(500).json({ error: 'db_error' })
        db.get(`SELECT COUNT(DISTINCT button_id) as buttons FROM events ${whereSql}`, params, (e4, buttonsRow) => {
          if (e4) return res.status(500).json({ error: 'db_error' })
          db.get(`SELECT MAX(created_at) as last_event_at FROM events ${whereSql}`, params, (e5, lastRow) => {
            if (e5) return res.status(500).json({ error: 'db_error' })
            const total = totalRow.total || 0
            const whatsapp = waRow ? waRow.whatsapp || 0 : 0
            const rate = total ? Math.round((whatsapp / total) * 1000) / 10 : 0
            res.json({ total_events: total, whatsapp_clicks: whatsapp, conversion_rate_pct: rate, unique_pages: pagesRow.pages || 0, unique_buttons: buttonsRow.buttons || 0, last_event_at: lastRow.last_event_at || null })
          })
        })
      })
    })
  })
})

app.get('/api/stats/summary', authMiddleware, (req, res) => {
  const { from, to } = req.query
  const where = []
  const params = []
  if (from) { where.push('datetime(created_at) >= datetime(?)'); params.push(from) }
  if (to) { where.push('datetime(created_at) <= datetime(?)'); params.push(to) }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : ''
  db.get(`SELECT COUNT(1) as total_events FROM events ${whereSql}`, params, (err, evRow) => {
    if (err) return res.status(500).json({ error: 'db_error' })
    db.get('SELECT COUNT(1) as total_users FROM users', [], (e1, uRow) => {
      if (e1) return res.status(500).json({ error: 'db_error' })
      db.get('SELECT COUNT(1) as total_clients FROM clients', [], (e2, clRow) => {
        if (e2) return res.status(500).json({ error: 'db_error' })
        db.get("SELECT COUNT(1) as active_subscriptions FROM clients WHERE status = 'ativo'", [], (e3, actRow) => {
          if (e3) return res.status(500).json({ error: 'db_error' })
          const wherePu = []
          const paramsPu = []
          if (from) { wherePu.push('datetime(purchase_date) >= datetime(?)'); paramsPu.push(from) }
          if (to) { wherePu.push('datetime(purchase_date) <= datetime(?)'); paramsPu.push(to) }
          wherePu.push('status = ?'); paramsPu.push('paid')
          const wPu = wherePu.length ? 'WHERE ' + wherePu.join(' AND ') : ''
          db.get(`SELECT COUNT(1) as total_purchases FROM purchases ${wPu}`, paramsPu, (e4, pRow) => {
            if (e4) return res.status(500).json({ error: 'db_error' })
            db.get('SELECT COUNT(DISTINCT button_id) as unique_buttons FROM events', [], (e5, ubRow) => {
              if (e5) return res.status(500).json({ error: 'db_error' })
              db.get('SELECT COUNT(DISTINCT page_url) as unique_pages FROM events', [], (e6, upRow) => {
                if (e6) return res.status(500).json({ error: 'db_error' })
                res.json({
                  total_clicks: evRow.total_events || 0,
                  total_users: uRow.total_users || 0,
                  total_purchases: pRow.total_purchases || 0,
                  active_subscriptions: actRow.active_subscriptions || 0,
                  unique_buttons: ubRow.unique_buttons || 0,
                  unique_pages: upRow.unique_pages || 0
                })
              })
            })
          })
        })
      })
    })
  })
})

app.get('/api/stats/totals', authMiddleware, (req, res) => {
  const { from, to } = req.query
  const whereEv = []
  const paramsEv = []
  if (from) { whereEv.push('datetime(created_at) >= datetime(?)'); paramsEv.push(from) }
  if (to) { whereEv.push('datetime(created_at) <= datetime(?)'); paramsEv.push(to) }
  const wEv = whereEv.length ? 'WHERE ' + whereEv.join(' AND ') : ''
  db.get(`SELECT COUNT(1) as total_clicks FROM events ${wEv}`, paramsEv, (e1, clicksRow) => {
    if (e1) return res.status(500).json({ error: 'db_error' })
    const wherePu = []
    const paramsPu = []
    if (from) { wherePu.push('datetime(purchase_date) >= datetime(?)'); paramsPu.push(from) }
    if (to) { wherePu.push('datetime(purchase_date) <= datetime(?)'); paramsPu.push(to) }
    wherePu.push('status = ?'); paramsPu.push('paid')
    const wPu = 'WHERE ' + wherePu.join(' AND ')
    db.get(`SELECT COUNT(1) as total_purchases FROM purchases ${wPu}`, paramsPu, (e2, puRow) => {
      if (e2) return res.status(500).json({ error: 'db_error' })
      db.get('SELECT COUNT(1) as total_users FROM users', [], (e3, uRow) => {
        if (e3) return res.status(500).json({ error: 'db_error' })
        db.get(`SELECT COUNT(1) as active_subscriptions FROM clients WHERE status = 'ativo'`, [], (e4, cRow) => {
          if (e4) return res.status(500).json({ error: 'db_error' })
          res.json({
            total_clicks: clicksRow.total_clicks || 0,
            total_users: uRow.total_users || 0,
            total_purchases: puRow.total_purchases || 0,
            total_active_subscriptions: cRow.active_subscriptions || 0
          })
        })
      })
    })
  })
})

app.get('/api/stats/products', authMiddleware, (req, res) => {
  const { from, to } = req.query
  const where = []
  const params = []
  if (from) { where.push('datetime(purchases.purchase_date) >= datetime(?)'); params.push(from) }
  if (to) { where.push('datetime(purchases.purchase_date) <= datetime(?)'); params.push(to) }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : ''
  const sql = `SELECT COALESCE(clients.plan, 'desconhecido') as plan, COUNT(1) as count, COALESCE(SUM(purchases.amount), 0) as revenue
               FROM purchases LEFT JOIN clients ON clients.id = purchases.client_id
               ${w}
               GROUP BY clients.plan
               ORDER BY count DESC`
  db.all(sql, params, (err, rows) => {
    if (err) return res.status(500).json({ error: 'db_error' })
    res.json({ items: rows })
  })
})

app.get('/api/stats/conversion', authMiddleware, (req, res) => {
  const { from, to, button_id, page_url, campaign } = req.query
  const where = []
  const params = []
  if (button_id) { where.push('button_id = ?'); params.push(button_id) }
  if (page_url) { where.push('page_url = ?'); params.push(page_url) }
  if (campaign) { where.push('campaign = ?'); params.push(campaign) }
  if (from) { where.push('datetime(created_at) >= datetime(?)'); params.push(from) }
  if (to) { where.push('datetime(created_at) <= datetime(?)'); params.push(to) }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : ''
  db.get(`SELECT COUNT(1) as total_clicks FROM events ${whereSql}`, params, (err, clicksRow) => {
    if (err) return res.status(500).json({ error: 'db_error' })
    const clientWhere = []
    const clientParams = []
    if (from) { clientWhere.push('datetime(purchase_date) >= datetime(?)'); clientParams.push(from) }
    if (to) { clientWhere.push('datetime(purchase_date) <= datetime(?)'); clientParams.push(to) }
    const clientWhereSql = clientWhere.length ? 'WHERE ' + clientWhere.join(' AND ') : ''
    db.get(`SELECT COUNT(1) as total_purchases FROM clients ${clientWhereSql}`, clientParams, (e2, purchasesRow) => {
      if (e2) return res.status(500).json({ error: 'db_error' })
      const total_clicks = clicksRow.total_clicks || 0
      const total_purchases = purchasesRow.total_purchases || 0
      const rate = total_clicks > 0 ? (total_purchases / total_clicks) : 0
      res.json({ total_clicks, total_purchases, rate })
    })
  })
})

app.get('/api/clients', authMiddleware, adminOnly, (req, res) => {
  const { page = 1, limit = 50, from, to, plan, status, q } = req.query
  const lim = Math.min(parseInt(limit, 10) || 50, 200)
  const offset = (Math.max(parseInt(page, 10) || 1, 1) - 1) * lim
  const where = []
  const params = []
  if (plan) { where.push('plan = ?'); params.push(plan) }
  if (status) { where.push('status = ?'); params.push(status) }
  if (from) { where.push('datetime(purchase_date) >= datetime(?)'); params.push(from) }
  if (to) { where.push('datetime(purchase_date) <= datetime(?)'); params.push(to) }
  if (q) { where.push('(name LIKE ? OR email LIKE ? OR phone LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`) }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : ''
  db.all(`SELECT id, name, email, phone, plan, status, purchase_date, next_charge_date, notes, created_at FROM clients ${whereSql} ORDER BY COALESCE(purchase_date, created_at) DESC LIMIT ? OFFSET ?`, [...params, lim, offset], (err, rows) => {
    if (err) return res.status(500).json({ error: 'db_error' })
    db.get(`SELECT COUNT(1) as c FROM clients ${whereSql}`, params, (e2, cRow) => {
      if (e2) return res.status(500).json({ error: 'db_error' })
      res.json({ items: rows, total: cRow.c, page: parseInt(page, 10) || 1, limit: lim })
    })
  })
})

app.post('/api/clients', authMiddleware, adminOnly, (req, res) => {
  const { name, email, phone, plan, purchase_date, next_charge_date, status = 'ativo', notes } = req.body || {}
  if (!name && !email) return res.status(400).json({ error: 'missing_fields' })
  if (purchase_date && !isDateStr(purchase_date)) return res.status(400).json({ error: 'invalid_date' })
  if (next_charge_date && !isDateStr(next_charge_date)) return res.status(400).json({ error: 'invalid_date' })
  db.run('INSERT INTO clients(name, email, phone, plan, purchase_date, status, notes, next_charge_date) VALUES(?,?,?,?,?,?,?,?)', [name || null, email || null, phone || null, plan || null, purchase_date || null, status || null, notes || null, next_charge_date || null], function (err) {
    if (err) return res.status(500).json({ error: 'db_error' })
    res.json({ id: this.lastID })
  })
})

app.put('/api/clients/:id', authMiddleware, adminOnly, (req, res) => {
  const id = parseInt(req.params.id, 10)
  if (!id) return res.status(400).json({ error: 'invalid_id' })
  const { name, email, phone, plan, purchase_date, next_charge_date, status, notes } = req.body || {}
  if (purchase_date && !isDateStr(purchase_date)) return res.status(400).json({ error: 'invalid_date' })
  if (next_charge_date && !isDateStr(next_charge_date)) return res.status(400).json({ error: 'invalid_date' })
  db.run('UPDATE clients SET name = ?, email = ?, phone = ?, plan = ?, purchase_date = ?, status = ?, notes = ?, next_charge_date = ? WHERE id = ?', [name || null, email || null, phone || null, plan || null, purchase_date || null, status || null, notes || null, next_charge_date || null, id], function (err) {
    if (err) return res.status(500).json({ error: 'db_error' })
    res.json({ ok: true })
  })
})

app.delete('/api/clients/:id', authMiddleware, adminOnly, (req, res) => {
  const id = parseInt(req.params.id, 10)
  if (!id) return res.status(400).json({ error: 'invalid_id' })
  db.run('DELETE FROM clients WHERE id = ?', [id], function (err) {
    if (err) return res.status(500).json({ error: 'db_error' })
    res.json({ ok: true })
  })
})

app.get('/api/purchases', authMiddleware, adminOnly, (req, res) => {
  const { page = 1, limit = 50, client_id, status, from, to, campaign } = req.query
  const lim = Math.min(parseInt(limit, 10) || 50, 200)
  const offset = (Math.max(parseInt(page, 10) || 1, 1) - 1) * lim
  const where = []
  const params = []
  if (client_id) { where.push('purchases.client_id = ?'); params.push(parseInt(client_id, 10)) }
  if (status) { where.push('purchases.status = ?'); params.push(status) }
  if (campaign) { where.push('purchases.campaign = ?'); params.push(campaign) }
  if (from) { where.push('datetime(purchases.purchase_date) >= datetime(?)'); params.push(from) }
  if (to) { where.push('datetime(purchases.purchase_date) <= datetime(?)'); params.push(to) }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : ''
  db.all(`SELECT 
            purchases.id,
            clients.name as client_name,
            clients.email as client_email,
            purchases.amount as amount,
            purchases.currency as currency,
            purchases.status as status,
            purchases.purchase_date as purchase_date,
            purchases.next_charge_date as next_charge_date,
            purchases.campaign as campaign
          FROM purchases
          LEFT JOIN clients ON clients.id = purchases.client_id
          ${w}
          ORDER BY purchases.purchase_date DESC LIMIT ? OFFSET ?`, [...params, lim, offset], (err, rows) => {
    if (err) return res.status(500).json({ error: 'db_error' })
    db.get(`SELECT COUNT(1) as c FROM purchases ${w}`, params, (e2, countRow) => {
      if (e2) return res.status(500).json({ error: 'db_error' })
      res.json({ items: rows, total: countRow.c, page: parseInt(page, 10) || 1, limit: lim })
    })
  })
})

app.post('/api/purchases', authMiddleware, adminOnly, (req, res) => {
  const { client_id, amount, currency = 'BRL', status = 'paid', purchase_date, next_charge_date, campaign } = req.body || {}
  if (!client_id || amount == null) return res.status(400).json({ error: 'missing_fields' })
  if (purchase_date && !isDateStr(purchase_date)) return res.status(400).json({ error: 'invalid_date' })
  if (next_charge_date && !isDateStr(next_charge_date)) return res.status(400).json({ error: 'invalid_date' })
  db.run('INSERT INTO purchases(client_id, amount, currency, status, purchase_date, next_charge_date, campaign) VALUES(?,?,?,?,?,?,?)', [parseInt(client_id, 10), Number(amount), currency, status, purchase_date || null, next_charge_date || null, campaign || null], function (err) {
    if (err) return res.status(500).json({ error: 'db_error' })
    res.json({ id: this.lastID })
  })
})

app.delete('/api/purchases/:id', authMiddleware, adminOnly, (req, res) => {
  const id = parseInt(req.params.id, 10)
  if (!id) return res.status(400).json({ error: 'invalid_id' })
  db.run('DELETE FROM purchases WHERE id = ?', [id], function (err) {
    if (err) return res.status(500).json({ error: 'db_error' })
    res.json({ ok: true })
  })
})

app.get('/api/purchases/export', authMiddleware, adminOnly, (req, res) => {
  const { client_id, status, from, to, campaign } = req.query
  const where = []
  const params = []
  if (client_id) { where.push('purchases.client_id = ?'); params.push(parseInt(client_id, 10)) }
  if (status) { where.push('purchases.status = ?'); params.push(status) }
  if (campaign) { where.push('purchases.campaign = ?'); params.push(campaign) }
  if (from) { where.push('datetime(purchases.purchase_date) >= datetime(?)'); params.push(from) }
  if (to) { where.push('datetime(purchases.purchase_date) <= datetime(?)'); params.push(to) }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : ''
  db.all(`SELECT 
            purchases.id,
            clients.name as client_name,
            clients.email as client_email,
            purchases.amount as amount,
            purchases.currency as currency,
            purchases.status as status,
            purchases.purchase_date as purchase_date,
            purchases.next_charge_date as next_charge_date,
            purchases.campaign as campaign
          FROM purchases
          LEFT JOIN clients ON clients.id = purchases.client_id
          ${w}
          ORDER BY purchases.purchase_date DESC`, params, (err, rows) => {
    if (err) return res.status(500).json({ error: 'db_error' })
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    const fname = `purchases_${from||'all'}_${to||'all'}_${status||'all'}_${campaign||'all'}_${client_id||'all'}`.replace(/\s+/g,'_')+`.csv`
    res.setHeader('Content-Disposition', `attachment; filename="${fname}"`)
    const header = 'id,client_name,client_email,amount,currency,status,purchase_date,next_charge_date,campaign\n'
    const esc = (v) => { const s = v == null ? '' : String(v); return '"' + s.replace(/"/g, '""') + '"' }
    const csv = rows.map(r => [r.id, esc(r.client_name), esc(r.client_email), r.amount, esc(r.currency), esc(r.status), esc(r.purchase_date), esc(r.next_charge_date), esc(r.campaign)].join(',')).join('\n')
    res.send(header + csv)
  })
})

app.use(express.static(path.join(__dirname, '..')))

app.listen(PORT, () => {
  console.log(`Servidor ativo em http://localhost:${PORT}/`)
})
const adminSseClients = new Set()
const siteSseClients = new Set()
const sseHeaders = { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' }
const sseWrite = (res, event, data) => { try { res.write(`event: ${event}\n` + `data: ${JSON.stringify(data)}\n\n`) } catch {} }
const verifyTokenFromQuery = (req) => {
  const t = req.query && req.query.token
  if (!t) return null
  try { return jwt.verify(String(t), JWT_SECRET) } catch { return null }
}

app.get('/api/events/stream', (req, res) => {
  const payload = verifyTokenFromQuery(req)
  if (!payload || payload.role !== 'admin') return res.status(401).json({ error: 'unauthorized' })
  res.writeHead(200, sseHeaders)
  adminSseClients.add(res)
  sseWrite(res, 'hello', { ts: Date.now() })
  req.on('close', () => { adminSseClients.delete(res) })
})

app.get('/live', (req, res) => {
  res.writeHead(200, sseHeaders)
  siteSseClients.add(res)
  sseWrite(res, 'hello', { ts: Date.now() })
  req.on('close', () => { siteSseClients.delete(res) })
})

const broadcastAdmin = (eventName, data) => { adminSseClients.forEach(c => sseWrite(c, eventName, data)) }
const broadcastSite = (eventName, data) => { siteSseClients.forEach(c => sseWrite(c, eventName, data)) }
app.post('/api/live/broadcast', (req, res) => {
  const payload = verifyTokenFromQuery(req)
  if (!payload || payload.role !== 'admin') return res.status(401).json({ error: 'unauthorized' })
  const msg = req.body || {}
  const { action, selector, value, attrs } = msg
  if (!action || !selector) return res.status(400).json({ error: 'missing_fields' })
  broadcastSite('control', { action, selector, value: value ?? null, attrs: attrs ?? null, ts: Date.now() })
  const extra = JSON.stringify({ action, selector, value, attrs })
  db.run('INSERT INTO events(button_id, page_url, campaign, extra_data, action_code, purchase_date, clicked_user_id) VALUES(?,?,?,?,?,?,?)', [null, null, null, extra, 'admin_control', null, String(payload.sub)], function () {})
  res.json({ ok: true })
})
