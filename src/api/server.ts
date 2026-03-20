import Fastify from 'fastify';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import { ctoAgent } from '../agents/cto-agent.js';
import { db } from '../db/schema.js';
import { messageBridge } from '../bridge/message-bridge.js';
import { randomUUID } from 'crypto';
import { EventEmitter } from 'events';
import { getProductFile } from '../services/product-storage.js';
import { queryAll, queryOne } from '../db/client.js';

const wsEmitter = new EventEmitter();
import { readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dashboardPath = join(__dirname, '../../dashboard');

export async function createServer() {
  const fastify = Fastify({ logger: true });

  await fastify.register(cors, { origin: true });
  await fastify.register(websocket);

  fastify.get('/dashboard', async (_request, reply) => {
    const indexPath = join(dashboardPath, 'index.html');
    if (existsSync(indexPath)) {
      return reply.type('text/html').send(readFileSync(indexPath, 'utf-8'));
    }
    return reply.status(404).send('Dashboard not found');
  });

  fastify.get('/api/health', async () => ({ status: 'ok', timestamp: new Date().toISOString() }));

  fastify.get('/api/agents', async () => {
    const allAgents = db.select.agents.all();
    return { agents: allAgents };
  });

  fastify.get('/api/agents/:id', async (request) => {
    const { id } = request.params as { id: string };
    const agent = db.select.agents.where({ id });
    if (!agent) {
      return { error: 'Agent not found' };
    }
    return { agent };
  });

  fastify.patch('/api/agents/:id/status', async (request) => {
    const { id } = request.params as { id: string };
    const { status } = request.body as { status: string };
    db.update.agents.set({ status }).where({ id }).run();
    return { success: true };
  });

  fastify.get('/api/tasks', async (request) => {
    const { status, assignedTo } = request.query as { status?: string; assignedTo?: string };
    
    if (status) {
      const tasks = db.select.tasks.where({ status }).all();
      return { tasks };
    }
    
    const allTasks = db.select.tasks.orderBy((db as any).createdAt).limit(50);
    let filteredTasks = allTasks;
    
    if (assignedTo) {
      filteredTasks = filteredTasks.filter((t: any) => t.assignedTo === assignedTo);
    }
    
    return { tasks: filteredTasks };
  });

  fastify.post('/api/tasks', async (request) => {
    const { title, description, priority } = request.body as { title: string; description?: string; priority?: number };
    const id = randomUUID();
    db.insert.tasks.values({
      id,
      title,
      description,
      priority: priority || 5,
      status: 'pending',
      created_by: 'api',
      created_at: new Date().toISOString(),
    }).run();
    return { success: true, id };
  });

  fastify.get('/api/tasks/:id', async (request) => {
    const { id } = request.params as { id: string };
    const task = db.select.tasks.where({ id });
    if (!task) {
      return { error: 'Task not found' };
    }
    return { task };
  });

  fastify.patch('/api/tasks/:id', async (request) => {
    const { id } = request.params as { id: string };
    const updates = request.body as Record<string, unknown>;
    const updateData: Record<string, any> = {};
    
    if (updates.status) updateData.status = updates.status;
    if (updates.assignedTo) updateData.assigned_to = updates.assignedTo;
    updateData.updated_at = new Date().toISOString();
    
    if (updates.status === 'completed') {
      updateData.completed_at = new Date().toISOString();
    }
    
    db.update.tasks.set(updateData).where({ id }).run();
    return { success: true };
  });

  fastify.get('/api/tasks/:id/results', async (request) => {
    const { id } = request.params as { id: string };
    const results = db.select.task_results.getByTask(id);
    return { results };
  });

  fastify.post('/api/heartbeat', async (request) => {
    const { worker, state } = request.body as { worker: string; state?: string };
    const agent = ctoAgent.getWorker(worker);
    if (agent) {
      await agent.heartbeat(state);
      return { success: true, status: agent.status };
    }
    return { success: false, error: 'Worker not found' };
  });

  fastify.post('/api/act', async (request) => {
    const { worker, action } = request.body as { worker: string; action: { type: string; [key: string]: unknown } };
    const agent = ctoAgent.getWorker(worker);
    if (agent) {
      await agent.act(action);
      return { success: true };
    }
    return { success: false, error: 'Worker not found' };
  });

  fastify.post('/api/command', async (request) => {
    const { command, from, fromUser, user } = request.body as { command: string; from?: string; fromUser?: string; user?: string };
    const sessionId = from || fromUser || user || 'default';
    const response = await ctoAgent.processCommand(command, sessionId);
    return response;
  });

  fastify.get('/api/products', async (request) => {
    const { userId, status } = request.query as { userId?: string; status?: string };
    let products = db.select.products.all();
    if (userId) {
      products = products.filter(p => p.user_id === userId);
    }
    if (status) {
      products = products.filter(p => p.status === status);
    }
    return { products };
  });

  fastify.get('/api/products/:id', async (request) => {
    const { id } = request.params as { id: string };
    const product = db.select.products.where({ id }).get();
    if (!product) {
      return { error: 'Product not found' };
    }
    return { product };
  });

  fastify.post('/api/products', async (request) => {
    const { title, content, type, format, userId } = request.body as { 
      title: string; content: string; type?: string; format?: string; userId?: string 
    };
    const id = randomUUID();
    db.insert.products.values({
      id,
      title,
      content,
      type: type || 'research',
      format: format || 'text',
      status: 'draft',
      user_id: userId || null,
      created_at: new Date().toISOString(),
    }).run();
    return { success: true, id };
  });

  fastify.patch('/api/products/:id', async (request) => {
    const { id } = request.params as { id: string };
    const updates = request.body as Record<string, unknown>;
    const updateData: Record<string, any> = { updated_at: new Date().toISOString() };
    
    if (updates.title) updateData.title = updates.title;
    if (updates.content) updateData.content = updates.content;
    if (updates.status) updateData.status = updates.status;
    if (updates.version) updateData.version = updates.version;
    
    db.update.products.set(updateData).where({ id }).run();
    return { success: true };
  });

  fastify.delete('/api/products/:id', async (request) => {
    const { id } = request.params as { id: string };
    db.delete('DELETE FROM products WHERE id = ?', [id]);
    return { success: true };
  });

  fastify.get('/api/products/:id/download', async (request, reply) => {
    const { id } = request.params as { id: string };
    const product = db.select.products.where({ id }).get();
    if (!product) {
      return reply.status(404).send({ error: 'Product not found' });
    }
    
    const filename = `${product.title.replace(/[^a-zA-Z0-9]/g, '_')}.md`;
    reply.header('Content-Disposition', `attachment; filename="${filename}"`);
    reply.type('text/markdown').send(product.content);
  });

  fastify.get('/api/products/:id/file', async (request, reply) => {
    const { id } = request.params as { id: string };
    const product = db.select.products.where({ id }).get();
    if (!product) {
      return reply.status(404).send({ error: 'Product not found' });
    }
    
    if (product.file_path) {
      const file = getProductFile(product.file_path);
      if (file) {
        const filename = `${product.title.replace(/[^a-zA-Z0-9]/g, '_')}.md`;
        reply.header('Content-Disposition', `attachment; filename="${filename}"`);
        reply.type('text/markdown').send(file.content);
        return;
      }
    }
    
    const filename = `${product.title.replace(/[^a-zA-Z0-9]/g, '_')}.md`;
    reply.header('Content-Disposition', `attachment; filename="${filename}"`);
    reply.type('text/markdown').send(product.content);
  });

  fastify.get('/products/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const product = db.select.products.where({ id }).get();
    
    if (!product) {
      return reply.status(404).type('text/html').send(`
        <html><head><title>Producto no encontrado</title>
        <style>
          body { font-family: system-ui; padding: 40px; background: #1a1a2e; color: #eee; }
          h1 { color: #e94560; }
          a { color: #0f4c75; }
        </style></head>
        <body>
          <h1>Producto no encontrado</h1>
          <p>El producto con ID "${id}" no existe.</p>
          <a href="/dashboard">← Volver al Dashboard</a>
        </body></html>
      `);
    }

    const statusColor = product.status === 'final' ? '#00d9a5' : '#ffd93d';
    const statusText = product.status === 'final' ? '✅ FINALIZADO' : '📝 BORRADOR';
    const typeIcon = product.type === 'code' ? '💻' : product.type === 'design' ? '🎨' : '🔍';
    const date = new Date(product.created_at).toLocaleDateString('es-ES', { 
      year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' 
    });

    const html = `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${product.title} - Virtual Office</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { 
      font-family: 'Segoe UI', system-ui, sans-serif; 
      background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
      color: #eee; 
      min-height: 100vh;
      line-height: 1.6;
    }
    .header {
      background: rgba(0,0,0,0.3);
      padding: 20px 40px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid rgba(255,255,255,0.1);
    }
    .header h1 { font-size: 1.2rem; color: #00d9a5; }
    .header a { color: #888; text-decoration: none; font-size: 0.9rem; }
    .header a:hover { color: #fff; }
    .container { max-width: 900px; margin: 0 auto; padding: 40px; }
    .meta {
      display: flex;
      gap: 20px;
      margin-bottom: 30px;
      flex-wrap: wrap;
    }
    .meta-item {
      background: rgba(255,255,255,0.05);
      padding: 15px 20px;
      border-radius: 12px;
      border: 1px solid rgba(255,255,255,0.1);
    }
    .meta-item label { display: block; font-size: 0.75rem; color: #888; margin-bottom: 5px; }
    .meta-item .value { font-size: 1rem; }
    .status { color: ${statusColor}; font-weight: 600; }
    .content {
      background: rgba(255,255,255,0.03);
      border-radius: 16px;
      padding: 40px;
      border: 1px solid rgba(255,255,255,0.1);
      white-space: pre-wrap;
      font-family: 'Consolas', 'Monaco', monospace;
      font-size: 0.95rem;
      line-height: 1.8;
      overflow-x: auto;
    }
    .actions {
      display: flex;
      gap: 15px;
      margin-top: 30px;
      flex-wrap: wrap;
    }
    .btn {
      padding: 12px 24px;
      border-radius: 8px;
      text-decoration: none;
      font-weight: 500;
      transition: all 0.2s;
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .btn-primary { background: #00d9a5; color: #1a1a2e; }
    .btn-primary:hover { background: #00f5c4; }
    .btn-secondary { background: rgba(255,255,255,0.1); color: #fff; border: 1px solid rgba(255,255,255,0.2); }
    .btn-secondary:hover { background: rgba(255,255,255,0.2); }
    @media (max-width: 600px) {
      .header { padding: 15px 20px; flex-direction: column; gap: 10px; }
      .container { padding: 20px; }
      .content { padding: 20px; font-size: 0.85rem; }
    }
  </style>
</head>
<body>
  <div class="header">
    <h1>${typeIcon} ${product.title}</h1>
    <a href="/dashboard">← Volver al Dashboard</a>
  </div>
  
  <div class="container">
    <div class="meta">
      <div class="meta-item">
        <label>Tipo</label>
        <div class="value">${typeIcon} ${product.type.charAt(0).toUpperCase() + product.type.slice(1)}</div>
      </div>
      <div class="meta-item">
        <label>Estado</label>
        <div class="value status">${statusText}</div>
      </div>
      <div class="meta-item">
        <label>Versión</label>
        <div class="value">v${product.version}</div>
      </div>
      <div class="meta-item">
        <label>Creado</label>
        <div class="value">${date}</div>
      </div>
    </div>
    
    <div class="content">${escapeHtml(product.content)}</div>
    
    <div class="actions">
      <a href="/api/products/${product.id}/file" class="btn btn-primary" download>📥 Descargar .md</a>
      <a href="/dashboard" class="btn btn-secondary">← Dashboard</a>
      ${product.status !== 'final' ? `<a href="/api/products/${product.id}/finalize" class="btn btn-secondary">✅ Finalizar</a>` : ''}
    </div>
  </div>
</body>
</html>`;

    return reply.type('text/html').send(html);
  });

  fastify.get('/api/products/:id/finalize', async (request, reply) => {
    const { id } = request.params as { id: string };
    const product = db.select.products.where({ id }).get();
    if (!product) {
      return reply.redirect('/dashboard?error=product_not_found');
    }
    db.update.products.set({ status: 'final', updated_at: new Date().toISOString() }).where({ id }).run();
    return reply.redirect(`/products/${id}`);
  });

  function escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;')
      .replace(/\n/g, '<br>');
  }

  fastify.get('/api/office/state', async () => {
    return ctoAgent.getTeamState();
  });

  fastify.get('/api/messages', async (request) => {
    const { platform, limit } = request.query as { platform?: string; limit?: number };
    let allMessages = db.select.messages.orderBy((db as any).timestamp).limit(limit || 50);
    
    if (platform) {
      allMessages = allMessages.filter(m => m.platform === platform);
    }
    
    return { messages: allMessages };
  });

  fastify.get('/api/activity', async (request) => {
    const { agentId, limit } = request.query as { agentId?: string; limit?: number };
    
    let allLogs = db.select.activity_log.orderBy((db as any).timestamp).limit(limit || 50);
    
    if (agentId) {
      allLogs = allLogs.filter(l => l.agent_id === agentId);
    }
    
    return { activity: allLogs };
  });

  fastify.get('/ws/office', { websocket: true }, (socket) => {
    console.log('[WebSocket] Client connected');

    const sendUpdate = () => {
      socket.send(JSON.stringify({
        type: 'state',
        data: ctoAgent.getTeamState(),
        timestamp: new Date().toISOString(),
      }));
    };

    sendUpdate();
    const interval = setInterval(sendUpdate, 5000);

    ctoAgent.on('statusChange', sendUpdate);
    ctoAgent.on('taskCompleted', (data) => {
      socket.send(JSON.stringify({
        type: 'taskCompleted',
        data,
        timestamp: new Date().toISOString(),
      }));
    });
    ctoAgent.on('workerSpeak', (data) => {
      socket.send(JSON.stringify({
        type: 'workerSpeak',
        data,
        timestamp: new Date().toISOString(),
      }));
    });

    const handleIncomingMessage = (data: any) => {
      socket.send(JSON.stringify({
        type: 'telegramMessage',
        data,
        timestamp: new Date().toISOString(),
      }));
    };

    const handleResponseSent = (data: any) => {
      socket.send(JSON.stringify({
        type: 'telegramResponse',
        data,
        timestamp: new Date().toISOString(),
      }));
    };

    messageBridge.on('messageProcessed', handleIncomingMessage);
    messageBridge.on('responseSent', handleResponseSent);

    socket.on('message', async (data) => {
      try {
        const message = JSON.parse(data.toString());
        if (message.type === 'command') {
          const response = await ctoAgent.processCommand(message.command, 'dashboard', 'dashboard');
          socket.send(JSON.stringify({
            type: 'commandResponse',
            data: response,
            timestamp: new Date().toISOString(),
          }));
        }
      } catch (e) {
        socket.send(JSON.stringify({ type: 'error', message: 'Invalid message format' }));
      }
    });

    socket.on('close', () => {
      console.log('[WebSocket] Client disconnected');
      clearInterval(interval);
      messageBridge.off('messageProcessed', handleIncomingMessage);
      messageBridge.off('responseSent', handleResponseSent);
    });
  });

  fastify.post('/api/external/clima', async (request) => {
    const result = await ctoAgent.processCommand('clima en Ciudad de Mexico', 'api');
    return result;
  });

  fastify.post('/api/external/buscar', async (request) => {
    const result = await ctoAgent.processCommand('buscar tendencias tecnologia 2026', 'api');
    return result;
  });

  fastify.post('/api/external/noticias', async (request) => {
    const result = await ctoAgent.processCommand('noticias de tecnologia', 'api');
    return result;
  });

  fastify.get('/api/history', async (request) => {
    const history = db.select.command_history.all().slice(0, 50);
    return { history };
  });

  fastify.get('/api/messages/telegram', async (request) => {
    const messages = db.select.messages.orderBy('timestamp').limit(100);
    return { messages };
  });

  fastify.get('/admin', async (request, reply) => {
    const tables = ['agents', 'tasks', 'products', 'conversations', 'activity_log', 'command_history', 'messages', 'agent_memory', 'task_results'];
    
    const html = `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>🔧 Admin - Base de Datos en Tiempo Real</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { 
      font-family: 'Segoe UI', system-ui, sans-serif; 
      background: #0d1117; 
      color: #c9d1d9; 
      min-height: 100vh;
    }
    .header {
      background: #161b22;
      padding: 20px 30px;
      border-bottom: 1px solid #30363d;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .header h1 { color: #58a6ff; font-size: 1.5rem; }
    .header a { color: #8b949e; text-decoration: none; padding: 8px 16px; background: #21262d; border-radius: 6px; }
    .header a:hover { background: #30363d; color: #fff; }
    .container { max-width: 1400px; margin: 0 auto; padding: 20px; }
    .stats-bar {
      display: flex;
      gap: 15px;
      margin-bottom: 20px;
      flex-wrap: wrap;
    }
    .stat-card {
      background: #161b22;
      padding: 15px 25px;
      border-radius: 10px;
      border: 1px solid #30363d;
    }
    .stat-card .label { font-size: 0.8rem; color: #8b949e; }
    .stat-card .value { font-size: 1.5rem; font-weight: bold; color: #58a6ff; }
    .table-tabs {
      display: flex;
      gap: 5px;
      margin-bottom: 20px;
      flex-wrap: wrap;
    }
    .table-tab {
      padding: 10px 20px;
      background: #21262d;
      border: 1px solid #30363d;
      border-radius: 8px;
      color: #8b949e;
      cursor: pointer;
      transition: all 0.2s;
    }
    .table-tab:hover { background: #30363d; color: #fff; }
    .table-tab.active { background: #238636; color: #fff; border-color: #238636; }
    .table-container {
      background: #161b22;
      border-radius: 10px;
      border: 1px solid #30363d;
      overflow: hidden;
    }
    .table-header {
      padding: 15px 20px;
      background: #21262d;
      border-bottom: 1px solid #30363d;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .table-header h2 { color: #f0f6fc; font-size: 1.1rem; }
    .refresh-btn {
      padding: 8px 16px;
      background: #238636;
      color: #fff;
      border: none;
      border-radius: 6px;
      cursor: pointer;
      font-size: 0.9rem;
    }
    .refresh-btn:hover { background: #2ea043; }
    .table-wrapper { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; }
    th, td { 
      padding: 12px 15px; 
      text-align: left; 
      border-bottom: 1px solid #30363d;
      font-size: 0.85rem;
    }
    th { 
      background: #21262d; 
      color: #8b949e; 
      font-weight: 600;
      position: sticky;
      top: 0;
    }
    tr:hover { background: #1c2128; }
    td { color: #c9d1d9; max-width: 300px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .id-cell { color: #58a6ff; font-family: monospace; font-size: 0.8rem; }
    .status-badge {
      padding: 4px 10px;
      border-radius: 20px;
      font-size: 0.75rem;
      font-weight: 500;
    }
    .status-pending { background: #f0883e33; color: #f0883e; }
    .status-completed { background: #23863633; color: #238636; }
    .status-in_progress { background: #58a6ff33; color: #58a6ff; }
    .status-final { background: #23863633; color: #238636; }
    .status-draft { background: #f0883e33; color: #f0883e; }
    .status-idle { background: #8b949e33; color: #8b949e; }
    .status-working { background: #a371f733; color: #a371f7; }
    .row-actions { display: flex; gap: 8px; }
    .row-actions button {
      padding: 4px 8px;
      background: #30363d;
      border: none;
      border-radius: 4px;
      color: #c9d1d9;
      cursor: pointer;
      font-size: 0.75rem;
    }
    .row-actions button:hover { background: #484f58; }
    .empty-state { padding: 40px; text-align: center; color: #8b949e; }
    .realtime-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      background: #238636;
      color: #fff;
      border-radius: 20px;
      font-size: 0.8rem;
      margin-left: 15px;
    }
    .realtime-badge::before {
      content: '';
      width: 8px;
      height: 8px;
      background: #fff;
      border-radius: 50%;
      animation: blink 1s infinite;
    }
    @keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }
    .pagination { padding: 15px; display: flex; justify-content: center; gap: 10px; }
    .pagination button {
      padding: 8px 16px;
      background: #21262d;
      border: 1px solid #30363d;
      color: #c9d1d9;
      border-radius: 6px;
      cursor: pointer;
    }
    .pagination button:hover { background: #30363d; }
    .pagination button:disabled { opacity: 0.5; cursor: not-allowed; }
    .search-box {
      padding: 15px 20px;
      background: #21262d;
      border-bottom: 1px solid #30363d;
    }
    .search-box input {
      width: 100%;
      padding: 10px 15px;
      background: #0d1117;
      border: 1px solid #30363d;
      border-radius: 6px;
      color: #c9d1d9;
      font-size: 0.9rem;
    }
    .search-box input:focus { outline: none; border-color: #58a6ff; }
  </style>
</head>
<body>
  <div class="header">
    <h1>🔧 Admin - Base de Datos en Tiempo Real <span class="realtime-badge">EN VIVO</span></h1>
    <a href="/dashboard">← Dashboard</a>
  </div>
  
  <div class="container">
    <div class="stats-bar" id="stats-bar"></div>
    
    <div class="table-tabs" id="table-tabs"></div>
    
    <div class="table-container">
      <div class="table-header">
        <h2 id="current-table-name">Selecciona una tabla</h2>
        <button class="refresh-btn" onclick="loadTable(currentTable)">🔄 Actualizar</button>
      </div>
      <div class="search-box">
        <input type="text" id="search-input" placeholder="Buscar en esta tabla..." onkeyup="filterTable()">
      </div>
      <div class="table-wrapper">
        <table id="data-table">
          <thead id="table-head"></thead>
          <tbody id="table-body"></tbody>
        </table>
      </div>
      <div class="pagination" id="pagination"></div>
    </div>
  </div>

  <script>
    const API = window.location.origin;
    let currentTable = 'tasks';
    let allData = [];
    let pageSize = 20;
    let currentPage = 1;
    
    const tableIcons = {
      agents: '🤖',
      tasks: '📋',
      products: '📦',
      conversations: '💬',
      activity_log: '📊',
      command_history: '⌨️',
      messages: '📨',
      agent_memory: '🧠',
      task_results: '✅'
    };
    
    const hiddenColumns = ['password', 'token', 'secret', 'key'];
    
    async function loadStats() {
      const tables = ['agents', 'tasks', 'products', 'conversations', 'activity_log', 'command_history', 'messages'];
      let html = '';
      for (const table of tables) {
        try {
          const res = await fetch(API + '/api/admin/table/' + table);
          const data = await res.json();
          html += '<div class="stat-card"><div class="label">' + (tableIcons[table] || '📄') + ' ' + table + '</div><div class="value">' + (data.rows?.length || 0) + '</div></div>';
        } catch (e) {}
      }
      document.getElementById('stats-bar').innerHTML = html;
    }
    
    async function loadTables() {
      const tables = ['agents', 'tasks', 'products', 'conversations', 'activity_log', 'command_history', 'messages', 'agent_memory', 'task_results'];
      const tabs = tables.map(t => 
        '<button class="table-tab' + (t === currentTable ? ' active' : '') + '" onclick="selectTable(\\'' + t + '\\')">' + 
        (tableIcons[t] || '📄') + ' ' + t + '</button>'
      ).join('');
      document.getElementById('table-tabs').innerHTML = tabs;
    }
    
    function selectTable(table) {
      currentTable = table;
      currentPage = 1;
      document.querySelectorAll('.table-tab').forEach(t => t.classList.remove('active'));
      event.target.classList.add('active');
      loadTable(table);
    }
    
    async function loadTable(table) {
      document.getElementById('current-table-name').textContent = table + ' (cargando...)';
      try {
        const res = await fetch(API + '/api/admin/table/' + table);
        const data = await res.json();
        allData = data.rows || [];
        document.getElementById('current-table-name').textContent = table + ' (' + allData.length + ' registros)';
        renderTable();
        loadStats();
      } catch (e) {
        document.getElementById('current-table-name').textContent = 'Error cargando ' + table;
      }
    }
    
    function filterTable() {
      const search = document.getElementById('search-input').value.toLowerCase();
      if (!search) {
        renderTable();
        return;
      }
      const headers = document.querySelectorAll('#table-head th');
      const rows = document.querySelectorAll('#table-body tr');
      const colIndex = Array.from(headers).findIndex(h => h.textContent.toLowerCase().includes(search));
      
      rows.forEach(row => {
        const cells = row.querySelectorAll('td');
        let match = false;
        cells.forEach(cell => {
          if (cell.textContent.toLowerCase().includes(search)) match = true;
        });
        row.style.display = match ? '' : 'none';
      });
    }
    
    function renderTable() {
      if (allData.length === 0) {
        document.getElementById('table-body').innerHTML = '<tr><td colspan="20" class="empty-state">No hay datos en esta tabla</td></tr>';
        document.getElementById('pagination').innerHTML = '';
        return;
      }
      
      const cols = Object.keys(allData[0]);
      const filteredCols = cols.filter(c => !hiddenColumns.some(h => c.toLowerCase().includes(h)));
      
      let thHtml = filteredCols.map(c => '<th>' + c + '</th>').join('');
      thHtml += '<th>Acciones</th>';
      document.getElementById('table-head').innerHTML = thHtml;
      
      const start = (currentPage - 1) * pageSize;
      const pageData = allData.slice(start, start + pageSize);
      
      let tbody = '';
      pageData.forEach((row, i) => {
        tbody += '<tr>';
        filteredCols.forEach(col => {
          let val = row[col];
          if (val === null || val === undefined) val = '<span style="color:#8b949e">null</span>';
          else if (typeof val === 'string' && val.length > 100) val = val.substring(0, 100) + '...';
          
          if (col === 'id' || col.endsWith('_id')) {
            tbody += '<td class="id-cell">' + val + '</td>';
          } else if (col === 'status') {
            tbody += '<td><span class="status-badge status-' + val + '">' + val + '</span></td>';
          } else {
            tbody += '<td>' + val + '</td>';
          }
        });
        tbody += '<td class="row-actions"><button onclick="viewRow(' + (start + i) + ')">👁️ Ver</button></td>';
        tbody += '</tr>';
      });
      document.getElementById('table-body').innerHTML = tbody;
      
      const totalPages = Math.ceil(allData.length / pageSize);
      let pagination = '';
      pagination += '<button onclick="goPage(' + (currentPage - 1) + ')" ' + (currentPage === 1 ? 'disabled' : '') + '>← Anterior</button>';
      pagination += '<span style="padding:8px 16px">Página ' + currentPage + ' de ' + totalPages + '</span>';
      pagination += '<button onclick="goPage(' + (currentPage + 1) + ')" ' + (currentPage === totalPages ? 'disabled' : '') + '>Siguiente →</button>';
      document.getElementById('pagination').innerHTML = pagination;
    }
    
    function goPage(page) {
      const totalPages = Math.ceil(allData.length / pageSize);
      if (page >= 1 && page <= totalPages) {
        currentPage = page;
        renderTable();
      }
    }
    
    function viewRow(index) {
      const row = allData[index];
      const json = JSON.stringify(row, null, 2);
      const w = window.open('', '_blank', 'width=800,height=600');
      w.document.write('<html><head><title>Detalle - ' + currentTable + '</title><style>body{font-family:monospace;padding:20px;background:#0d1117;color:#c9d1d9;margin:0}pre{white-space:pre-wrap;word-break:break-all}</style></head><body><h2>' + currentTable + ' #' + index + '</h2><pre>' + json.replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</pre><button onclick="window.print()" style="padding:10px 20px;margin-top:20px">🖨️ Imprimir</button></body></html>');
    }
    
    loadTables();
    loadTable(currentTable);
    loadStats();
    setInterval(() => { loadTable(currentTable); }, 10000);
  </script>
</body>
</html>`;

    return reply.type('text/html').send(html);
  });

  fastify.get('/api/admin/tables', async () => {
    return { tables: ['agents', 'tasks', 'products', 'conversations', 'activity_log', 'command_history', 'messages', 'agent_memory', 'task_results'] };
  });

  fastify.get('/api/admin/table/:table', async (request) => {
    const { table } = request.params as { table: string };
    const allowedTables = ['agents', 'tasks', 'products', 'conversations', 'activity_log', 'command_history', 'messages', 'agent_memory', 'task_results'];
    
    if (!allowedTables.includes(table)) {
      return { error: 'Tabla no permitida', rows: [] };
    }

    try {
      const rows = queryAll(`SELECT * FROM ${table} ORDER BY 1 DESC LIMIT 500`);
      return { table, rows, count: rows.length };
    } catch (e: any) {
      return { error: e.message, rows: [] };
    }
  });

  fastify.get('/api/admin/table/:table/row/:id', async (request) => {
    const { table, id } = request.params as { table: string; id: string };
    const allowedTables = ['agents', 'tasks', 'products', 'conversations', 'command_history', 'messages', 'agent_memory', 'task_results'];
    
    if (!allowedTables.includes(table)) {
      return { error: 'Tabla no permitida' };
    }

    try {
      const row = queryOne(`SELECT * FROM ${table} WHERE id = ?`, [id]);
      return { row };
    } catch (e: any) {
      return { error: e.message };
    }
  });

  return fastify;
}
