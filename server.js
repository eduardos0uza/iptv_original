const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

const db = require('./database/db');
const authRoutes = require('./routes/auth');
const leadsRoutes = require('./routes/leads');
const ordersRoutes = require('./routes/orders');
const metricsRoutes = require('./routes/metrics');
const webhookRoutes = require('./routes/webhook');
const clicksRoutes = require('./routes/clicks');
const siteRoutes = require('./routes/site');
const contactsRoutes = require('./routes/contacts');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.text({ type: 'text/plain' }));
app.use(bodyParser.urlencoded({ extended: true }));

// Servir arquivos estáticos
app.use(express.static(path.join(__dirname, '.')));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  skip: (req) => String(req.path||'').endsWith('/events')
});
app.use('/api/', limiter);

// Rotas da API
app.use('/api/auth', authRoutes);
app.use('/api/leads', leadsRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/metrics', metricsRoutes);
app.use('/api/webhook', webhookRoutes);
app.use('/api/clicks', clicksRoutes);
app.use('/api/site', siteRoutes);
app.use('/api/contacts', contactsRoutes);

// Rota para servir o index.html
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Rota para servir o admin
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin', 'index.html'));
});

// Inicializar banco de dados e servidor
db.init().then(() => {
  app.listen(PORT, () => {
    console.log(`🚀 Servidor rodando na porta ${PORT}`);
    console.log(`📊 Admin disponível em http://localhost:${PORT}/admin`);
  });
}).catch(err => {
  console.error('❌ Erro ao inicializar banco de dados:', err);
  process.exit(1);
});

module.exports = app;

