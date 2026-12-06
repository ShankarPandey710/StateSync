import 'dotenv/config';
import http from 'http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { Server } from 'socket.io';
import { setupSocket } from './socket.js';
import { requireAuth } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import stateRoutes from './routes/states.js';
import historyRoutes from './routes/history.js';
import deviceRoutes from './routes/devices.js';
import activityRoutes from './routes/activity.js';

const { PORT = 5000, MONGODB_URI, JWT_SECRET, ENCRYPTION_KEY, CLIENT_ORIGIN = 'http://localhost:5173' } = process.env;
if (!MONGODB_URI || !JWT_SECRET) { console.error('Missing MONGODB_URI or JWT_SECRET. Copy .env.example to .env first.'); process.exit(1); }
if (!/^[0-9a-f]{64}$/i.test(ENCRYPTION_KEY || '')) { console.error('ENCRYPTION_KEY must be 64 hex characters (see .env.example).'); process.exit(1); }

const origins = CLIENT_ORIGIN.split(',').map((s) => s.trim());
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: origins } });
app.set('io', io);
setupSocket(io);

app.use(helmet());
app.use(cors({ origin: origins }));
app.use(express.json({ limit: '5mb' }));
app.use(morgan('dev'));

app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, max: 100, standardHeaders: true, legacyHeaders: false }), authRoutes);
app.use('/api/states', requireAuth, stateRoutes);
app.use('/api/history', requireAuth, historyRoutes);
app.use('/api/devices', requireAuth, deviceRoutes);
app.use('/api/activity', requireAuth, activityRoutes);

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (!err.status) console.error(err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Server error' });
});

mongoose.connect(MONGODB_URI)
  .then(() => server.listen(PORT, () => console.log(`StateSync API listening on :${PORT}`)))
  .catch((e) => { console.error('MongoDB connection failed:', e.message); process.exit(1); });
