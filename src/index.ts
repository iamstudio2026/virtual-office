import 'dotenv/config';
import { createServer } from './api/server.js';
import { initDatabase } from './db/schema.js';
import { initializeTelegram } from './bridge/telegram.js';
import { ctoAgent } from './agents/cto-agent.js';
import { messageBridge } from './bridge/message-bridge.js';

async function main() {
  console.log(`
╔═══════════════════════════════════════════════════════════╗
║                                                           ║
║   🏢 Virtual Office - AI Agent Ecosystem                  ║
║                                                           ║
║   CTO Agent coordinando el equipo...                      ║
║                                                           ║
╚═══════════════════════════════════════════════════════════╝
  `);

  await initDatabase();
  console.log('[System] Database initialized');

  await ctoAgent.initialize();
  console.log('[System] CTO Agent initialized with workers');

  initializeTelegram();
  messageBridge.start();
  console.log('[System] Message bridge started');

  const server = await createServer();
  const port = parseInt(process.env.PORT || '4321');
  
  await server.listen({ port, host: '0.0.0.0' });
  
  console.log(`
╔═══════════════════════════════════════════════════════════╗
║                    ✅ Server Ready                         ║
╠═══════════════════════════════════════════════════════════╣
║  API:       http://localhost:${port}                         
║  WebSocket: ws://localhost:${port}/ws/office                 
║  Health:    http://localhost:${port}/api/health               
║  Dashboard: http://localhost:${port}/dashboard/               
╚═══════════════════════════════════════════════════════════╝

Comandos disponibles:
  • "crear tarea: [descripción]" - Nueva tarea
  • "status" - Estado del sistema
  • "workers" - Ver equipo
  • "tareas" - Lista de tareas
  • "reunión" - Standup del equipo
  • [cualquier texto] - Conversación natural

Conecta con tu bot de Telegram para controlar desde allá.
  `);

  process.on('SIGINT', async () => {
    console.log('\n[System] Shutting down...');
    await server.close();
    process.exit(0);
  });
}

main().catch(console.error);
