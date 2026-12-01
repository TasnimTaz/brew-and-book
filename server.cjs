const { createServer } = require('http');
const os = require('os');
const next = require('next');
const { Server } = require('socket.io');

const dev = process.env.NODE_ENV !== 'production';
// Render (and Docker) may set HOSTNAME, so only bind HOST explicitly. Default to all interfaces.
const hostname = process.env.HOST || '0.0.0.0';
const port = parseInt(process.env.PORT || '3000', 10);
const publicUrl = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/+$/, '');

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const httpServer = createServer((req, res) => handle(req, res));
  const io = new Server(httpServer, {
    cors: { origin: dev ? true : (publicUrl || false), methods: ['GET', 'POST'] },
    path: '/socket.io',
  });

  global.__brewBookIO = io;

  const valid = (p) => p && /^\d{4}-\d{2}-\d{2}$/.test(String(p.date)) && Number.isInteger(Number(p.slotId));
  io.on('connection', (socket) => {
    socket.on('join-slot', (p) => { if (valid(p)) socket.join(`slot:${p.date}:${Number(p.slotId)}`); });
    socket.on('leave-slot', (p) => { if (valid(p)) socket.leave(`slot:${p.date}:${Number(p.slotId)}`); });
  });

  httpServer.on('error', (error) => {
    console.error('HTTP server error', error);
  });

  httpServer.listen(port, hostname, () => {
    console.log('> Brew & Book ready');
    console.log(`  - Local:   http://localhost:${port}`);
    const nets = os.networkInterfaces();
    const seen = new Set();
    for (const name of Object.keys(nets)) {
      for (const net of nets[name] || []) {
        if (net.family === 'IPv4' && !net.internal && !seen.has(net.address)) {
          seen.add(net.address);
          console.log(`  - Network: http://${net.address}:${port} (${name})`);
        }
      }
    }
    if (seen.size === 0) {
      console.log('  - Network: use your machine IP on the same Wi-Fi/LAN');
    }
  });

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`> ${signal} received, shutting down`);

    const force = setTimeout(() => {
      console.error('> Forced shutdown after timeout');
      process.exit(1);
    }, 15_000);
    force.unref();

    try {
      io.close();
    } catch (error) {
      console.error('Socket.IO close failed', error);
    }

    const finish = async () => {
      try {
        await app.close?.();
      } catch (error) {
        console.error('Next.js close failed', error);
      }
      try {
        await global.__brewBookPool?.end?.();
      } catch (error) {
        console.error('Database pool close failed', error);
      }
      clearTimeout(force);
      process.exit(0);
    };

    if (!httpServer.listening) {
      void finish();
      return;
    }
    httpServer.close((error) => {
      if (error && error.code !== 'ERR_SERVER_NOT_RUNNING') {
        console.error('HTTP server close failed', error);
      }
      void finish();
    });
    httpServer.closeIdleConnections?.();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}).catch((error) => {
  console.error('Failed to start Brew & Book', error);
  process.exit(1);
});
