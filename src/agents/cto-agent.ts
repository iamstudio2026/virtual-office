import { EventEmitter } from 'events';
import { db } from '../db/schema.js';
import { LLMClient } from '../utils/llm.js';
import { BaseAgent, Task, AgentStatus } from './base-agent.js';
import { WorkerAlpha, WorkerBeta, WorkerGamma } from './workers.js';
import { randomUUID } from 'crypto';
import { saveProduct, getProductFile, deleteProductFile } from '../services/product-storage.js';

export interface CTOResponse {
  success: boolean;
  message: string;
  data?: unknown;
}

export class CTOAgent extends EventEmitter {
  public id = 'cto-agent';
  public name = 'CTO';
  public avatar = '🎯';
  public status: AgentStatus = 'idle';
  public workers: Map<string, BaseAgent> = new Map();
  public currentTopic: string = '';
  
  private llm: LLMClient;
  private pendingTasks: Task[] = [];

  constructor() {
    super();
    this.llm = new LLMClient();
    this.initializeWorkers();
  }

  private initializeWorkers(): void {
    const alpha = new WorkerAlpha({ id: 'worker-alpha', name: 'Alpha' });
    const beta = new WorkerBeta({ id: 'worker-beta', name: 'Beta' });
    const gamma = new WorkerGamma({ id: 'worker-gamma', name: 'Gamma' });

    this.workers.set(alpha.id, alpha);
    this.workers.set(beta.id, beta);
    this.workers.set(gamma.id, gamma);

    alpha.on('taskCompleted', (data) => this.emit('taskCompleted', data));
    beta.on('taskCompleted', (data) => this.emit('taskCompleted', data));
    gamma.on('taskCompleted', (data) => this.emit('taskCompleted', data));

    alpha.on('speak', (data) => this.emit('workerSpeak', data));
    beta.on('speak', (data) => this.emit('workerSpeak', data));
    gamma.on('speak', (data) => this.emit('workerSpeak', data));
  }

  async initialize(): Promise<void> {
    for (const worker of this.workers.values()) {
      await worker.initialize();
    }
    this.log('initialized', 'CTO Agent and all workers initialized');
  }

  private log(action: string, details: string): void {
    console.log(`\x1b[35m[CTO]\x1b[0m ${action}: ${details}`);
    db.insert.activity_log.values({
      agent_id: this.id,
      action,
      details,
      timestamp: new Date().toISOString(),
    }).run();
  }

  async processCommand(input: string, fromUser?: string, platform?: string): Promise<CTOResponse> {
    const commandId = randomUUID();
    const sessionId = fromUser || 'default';
    
    this.log('command_received', `From ${sessionId}: ${input}`);
    this.status = 'thinking';
    this.emit('statusChange', this.status);

    const normalizedInput = input.toLowerCase().trim();
    let response: CTOResponse;
    
    try {
      if (normalizedInput.startsWith('crear tarea:') || normalizedInput.startsWith('create task:')) {
        response = await this.handleCreateTask(input, fromUser);
      } else if (normalizedInput === 'status' || normalizedInput === 'estado') {
        response = await this.handleStatus();
      } else if (normalizedInput.startsWith('asignar') || normalizedInput.startsWith('assign')) {
        response = await this.handleAssign(input);
      } else if (normalizedInput.startsWith('ping')) {
        response = await this.handlePing(input);
      } else if (normalizedInput === 'workers' || normalizedInput === 'equipo') {
        response = await this.handleWorkers();
      } else if (normalizedInput.startsWith('tareas') || normalizedInput === 'tasks') {
        response = await this.handleListTasks();
      } else if (normalizedInput === 'reunión' || normalizedInput === 'standup') {
        response = await this.handleStandup();
      } else if (normalizedInput === 'help' || normalizedInput === 'ayuda') {
        response = this.handleHelp();
      } else if (normalizedInput.startsWith('eliminar') || normalizedInput.startsWith('delete')) {
        response = await this.handleDeleteTask(input);
      } else if (normalizedInput.startsWith('prioridad') || normalizedInput.startsWith('priority')) {
        response = await this.handleSetPriority(input);
      } else if (normalizedInput === 'completar' || normalizedInput.startsWith('done')) {
        response = await this.handleCompleteTask(input);
      } else if (normalizedInput.startsWith('ejecutar') || normalizedInput.startsWith('execute')) {
        response = await this.handleExecute(input, sessionId);
      } else if (normalizedInput === 'reset' || normalizedInput === 'olvida') {
        response = this.handleReset(sessionId);
      } else if (normalizedInput.startsWith('ver producto') || normalizedInput.startsWith('producto')) {
        response = await this.handleViewProduct(input, sessionId);
      } else if (normalizedInput === 'mis productos' || normalizedInput === 'productos' || normalizedInput === 'entregables') {
        response = await this.handleListProducts(sessionId);
      } else if (normalizedInput.startsWith('eliminar producto') || normalizedInput.startsWith('borra producto')) {
        response = await this.handleDeleteProduct(input);
      } else if (normalizedInput.startsWith('modificar producto') || normalizedInput.startsWith('actualiza producto')) {
        response = await this.handleUpdateProduct(input, sessionId);
      } else if (normalizedInput.startsWith('finalizar producto') || normalizedInput.startsWith('aprobar producto')) {
        response = await this.handleFinalizeProduct(input);
      } else if (normalizedInput.startsWith('descargar producto') || normalizedInput.startsWith('download producto')) {
        response = await this.handleDownloadProduct(input);
      } else if (normalizedInput === 'clear' || normalizedInput === 'limpiar') {
        response = this.handleClear();
      } else if (normalizedInput.startsWith('buscar ') || normalizedInput.startsWith('search ')) {
        response = await this.handleSearch(input);
      } else if (normalizedInput.startsWith('clima ') || normalizedInput.startsWith('weather ')) {
        response = await this.handleWeather(input);
      } else if (normalizedInput.startsWith('noticias') || normalizedInput.startsWith('news')) {
        response = await this.handleNews();
      } else if (normalizedInput === 'resumen' || normalizedInput === 'summary' || normalizedInput === 'daily') {
        response = await this.handleDailySummary();
      } else {
        response = await this.handleNaturalLanguage(input, sessionId);
      }
    } finally {
      this.status = 'idle';
      this.emit('statusChange', this.status);
    }

    db.insert.conversations.add(sessionId, 'user', input);
    db.insert.conversations.add(sessionId, 'assistant', response.message, this.currentTopic);
    db.select.command_history.add(input, response.message, response.success, fromUser, platform);
    
    return response;
  }

  private async handleCreateTask(input: string, fromUser?: string): Promise<CTOResponse> {
    const titleMatch = input.match(/(?:crear tarea:|create task:)\s*(.+)/i);
    if (!titleMatch) {
      return { success: false, message: 'Formato incorrecto. Usa: crear tarea: [descripción]' };
    }

    const title = titleMatch[1].trim();
    const taskId = randomUUID();
    
    db.insert.tasks.values({
      id: taskId,
      title,
      status: 'pending',
      priority: 5,
      created_by: fromUser || 'human',
      created_at: new Date().toISOString(),
    }).run();

    const assigned = await this.assignTaskToBestWorker({ id: taskId, title, status: 'pending', priority: 5 });

    return {
      success: true,
      message: `Tarea creada: "${title}"\n${assigned}`,
    };
  }

  private async assignTaskToBestWorker(task: Task): Promise<string> {
    const workerScores: { worker: BaseAgent; score: number }[] = [];
    
    for (const worker of this.workers.values()) {
      let score = 0;
      for (const skill of worker.skills) {
        if (task.title.toLowerCase().includes(skill.replace('_', ' '))) {
          score += 10;
        }
        if (task.title.toLowerCase().includes(worker.role)) {
          score += 5;
        }
      }
      if (worker.status === 'idle') {
        score += 3;
      }
      workerScores.push({ worker, score });
    }

    workerScores.sort((a, b) => b.score - a.score);
    const bestWorker = workerScores[0]?.worker;

    if (bestWorker && bestWorker.status === 'idle') {
      await bestWorker.workOnTask(task);
      return `Asignada a ${bestWorker.name} (${bestWorker.role})`;
    }

    this.pendingTasks.push(task);
    return `Sin workers disponibles. Tarea en cola. Workers disponibles: ${this.getAvailableWorkers()}`;
  }

  private getAvailableWorkers(): string {
    return Array.from(this.workers.values())
      .filter(w => w.status === 'idle')
      .map(w => w.name)
      .join(', ') || 'ninguno';
  }

  private async handleStatus(): Promise<CTOResponse> {
    const workerStatuses = Array.from(this.workers.values()).map(w => ({
      name: w.name,
      role: w.role,
      status: w.status,
      avatar: w.avatar,
      currentTask: w.currentTask?.title,
    }));

    const pendingTasks = db.select.tasks.where({ status: 'pending' }).all();
    const inProgressTasks = db.select.tasks.where({ status: 'in_progress' }).all();

    return {
      success: true,
      message: `📊 **Estado del Sistema**

**CTO:** ${this.status}
**Workers activos:** ${workerStatuses.filter(w => w.status !== 'offline').length}/${this.workers.size}

${workerStatuses.map(w => `• ${w.avatar || ''} ${w.name} (${w.role}): ${w.status}${w.currentTask ? ` → ${w.currentTask}` : ''}`).join('\n')}

**Tareas:** ${pendingTasks.length} pendientes, ${inProgressTasks.length} en progreso`,
      data: { workers: workerStatuses, pendingTasks, inProgressTasks },
    };
  }

  private async handleAssign(input: string): Promise<CTOResponse> {
    const match = input.match(/(?:asignar|assign)\s+(\w+)\s+a\s+(.+)/i);
    if (!match) {
      return { success: false, message: 'Formato: asignar [agente] a [tarea]' };
    }

    const agentName = match[1].toLowerCase();
    const taskTitle = match[2].toLowerCase();

    const worker = Array.from(this.workers.values()).find(
      w => w.name.toLowerCase() === agentName
    );

    if (!worker) {
      return { success: false, message: `Agente "${agentName}" no encontrado` };
    }

    const allTasks = db.select.tasks.all();
    const task = allTasks.find(t => t.id === taskTitle || t.title.toLowerCase().includes(taskTitle));

    if (!task) {
      return { success: false, message: `Tarea no encontrada` };
    }

    await worker.workOnTask({
      id: task.id,
      title: task.title,
      description: task.description || undefined,
      status: 'pending',
      priority: task.priority || 5,
    });

    return { success: true, message: `Tarea "${task.title}" asignada a ${worker.name}` };
  }

  private async handlePing(input: string): Promise<CTOResponse> {
    const match = input.match(/(?:ping)\s*(\w*)/i);
    const target = match?.[1];

    if (!target) {
      return this.handleStatus();
    }

    const worker = Array.from(this.workers.values()).find(
      w => w.name.toLowerCase() === target.toLowerCase()
    );

    if (!worker) {
      return { success: false, message: `Agente "${target}" no encontrado` };
    }

    return {
      success: true,
      message: `${worker.avatar} **${worker.name}** está ${worker.status}${worker.currentTask ? `\nTrabajo actual: ${worker.currentTask.title}` : ''}`,
      data: worker.getState(),
    };
  }

  private async handleWorkers(): Promise<CTOResponse> {
    const workerList = Array.from(this.workers.values()).map(w => ({
      name: w.name,
      role: w.role,
      skills: w.skills,
      status: w.status,
      avatar: w.avatar,
    }));

    return {
      success: true,
      message: `**Equipo de Agentes**\n\n${workerList.map(w => 
        `• ${w.avatar || ''} **${w.name}** (${w.role})\n  Skills: ${w.skills.join(', ')}\n  Status: ${w.status}`
      ).join('\n\n')}`,
      data: workerList,
    };
  }

  private async handleListTasks(): Promise<CTOResponse> {
    const allTasks = db.select.tasks.orderBy('created_at').limit(10);
    
    if (allTasks.length === 0) {
      return { success: true, message: 'No hay tareas registradas' };
    }

    const formattedTasks = allTasks.map(t => {
      const assignedWorker = this.workers.get(t.assigned_to || '');
      const assignee = assignedWorker ? assignedWorker.name : 'Sin asignar';
      return `• [${t.status}] ${t.title} → ${assignee}`;
    });

    return {
      success: true,
      message: `**Tareas Recientes**\n\n${formattedTasks.join('\n')}`,
      data: allTasks,
    };
  }

  private async handleStandup(): Promise<CTOResponse> {
    this.log('standup', 'Starting standup meeting');
    
    const reports: string[] = [];
    
    for (const worker of this.workers.values()) {
      const report = await worker.think(`
Eres ${worker.name}, un agente ${worker.role}. 
Da un breve reporte de standup (2-3 líneas) indicando:
1. Qué estás haciendo actualmente
2. Si hay bloqueos
3. Qué viene después

Sé breve y directo.`);
      reports.push(`${worker.avatar} **${worker.name}:** ${report}`);
    }

    return {
      success: true,
      message: `📋 **Standup del Equipo**\n\n${reports.join('\n\n')}`,
      data: { reports },
    };
  }

  private handleHelp(): CTOResponse {
    return {
      success: true,
      message: `**Comandos Disponibles:**

📦 *Productos/Entregables*
• \`ejecutar [tema]\` - Crear producto
• \`mis productos\` - Ver todos tus productos
• \`ver producto [id]\` - Ver producto completo
• \`modificar producto [id] [título]\` - Cambiar título
• \`finalizar producto [id]\` - Marcar como finalizado
• \`eliminar producto [id]\` - Borrar producto
• \`descargar producto [id]\` - Obtener link de descarga

📋 *Gestión de Tareas*
• \`crear tarea: [descripción]\` - Crear nueva tarea
• \`tareas\` - Ver lista de tareas
• \`prioridad [1-5] [tarea]\` - Cambiar prioridad
• \`completar [tarea]\` - Marcar como completada

👥 *Equipo*
• \`workers\` - Ver equipo de agentes
• \`ping [agente]\` - Estado de un agente
• \`reunión\` - Standup del equipo

💬 *Conversación*
• \`continúa\` / \`hazlo\` - Continuar última tarea
• \`dime sobre [tema]\` - Investigar tema
• \`reset\` - Limpiar conversación

📊 *Sistema*
• \`status\` - Estado del sistema
• \`help\` - Esta ayuda`,
    };
  }

  private async handleDeleteTask(input: string): Promise<CTOResponse> {
    const match = input.match(/(?:eliminar|delete)\s*(.+)?/i);
    const taskTitle = match?.[1]?.toLowerCase();

    if (!taskTitle) {
      return { success: false, message: 'Uso: eliminar [tarea]' };
    }

    const allTasks = db.select.tasks.all();
    const task = allTasks.find(t => t.id === taskTitle || t.title.toLowerCase().includes(taskTitle));

    if (!task) {
      return { success: false, message: `Tarea no encontrada` };
    }

    db.delete(`DELETE FROM tasks WHERE id = ?`, [task.id]);
    this.log('task_deleted', `Deleted task: ${task.title}`);

    return { success: true, message: `✅ Tarea "${task.title}" eliminada` };
  }

  private async handleSetPriority(input: string): Promise<CTOResponse> {
    const match = input.match(/(?:prioridad|priority)\s+(\d+)\s+(.+)/i);
    
    if (!match) {
      return { success: false, message: 'Uso: prioridad [1-5] [tarea]' };
    }

    const priority = parseInt(match[1]);
    const taskTitle = match[2].toLowerCase();

    if (priority < 1 || priority > 5) {
      return { success: false, message: 'La prioridad debe ser entre 1 (alta) y 5 (baja)' };
    }

    const allTasks = db.select.tasks.all();
    const task = allTasks.find(t => t.id === taskTitle || t.title.toLowerCase().includes(taskTitle));

    if (!task) {
      return { success: false, message: `Tarea no encontrada` };
    }

    db.update.tasks.set({ priority }).where({ id: task.id }).run();
    this.log('priority_changed', `Task ${task.title} priority set to ${priority}`);

    return { success: true, message: `✅ Prioridad de "${task.title}" cambiada a ${priority}` };
  }

  private async handleCompleteTask(input: string): Promise<CTOResponse> {
    const match = input.match(/(?:completar|done)\s*(.+)?/i);
    const taskTitle = match?.[1]?.toLowerCase();

    if (!taskTitle) {
      return { success: false, message: 'Uso: completar [tarea]' };
    }

    const allTasks = db.select.tasks.all();
    const task = allTasks.find(t => t.id === taskTitle || t.title.toLowerCase().includes(taskTitle));

    if (!task) {
      return { success: false, message: `Tarea no encontrada` };
    }

    db.update.tasks.set({ status: 'completed', completed_at: new Date().toISOString() }).where({ id: task.id }).run();
    this.log('task_completed_manual', `Task completed manually: ${task.title}`);

    return { success: true, message: `✅ Tarea "${task.title}" marcada como completada` };
  }

  private async handleExecute(input: string, sessionId: string): Promise<CTOResponse> {
    const match = input.match(/(?:ejecutar|execute)\s+(.+)/i);
    let query = match?.[1];

    if (!query) {
      return { success: false, message: 'Uso: ejecutar [tarea/pregunta]' };
    }

    query = query.trim();
    this.currentTopic = query;
    
    const taskId = randomUUID();
    this.log('direct_execution', `User asked: ${query}`);
    this.emit('workerSpeak', { agent: 'CTO', message: `Processing: ${query}` });
    
    db.insert.tasks.values({
      id: taskId,
      title: query,
      status: 'pending',
      priority: 1,
      created_by: sessionId,
      created_at: new Date().toISOString(),
    }).run();

    const task = { id: taskId, title: query, status: 'pending' as const, priority: 1 };
    const worker = this.findBestWorker(query);
    
    if (!worker) {
      return { success: false, message: 'No hay workers disponibles' };
    }

    this.emit('workerSpeak', { agent: worker.name, message: `Working on: ${query}` });
    const result = await worker.workOnTask(task);
    
    const productId = randomUUID();
    const productType = worker.role === 'dev' ? 'code' : worker.role === 'design' ? 'design' : 'research';
    
    const savedProduct = saveProduct(productId, query, result, 'md');
    
    db.insert.products.values({
      id: productId,
      title: query,
      type: productType,
      content: result,
      format: 'markdown',
      status: 'draft',
      user_id: sessionId,
      parent_task_id: taskId,
      version: 1,
      file_path: savedProduct.filePath,
      created_at: new Date().toISOString(),
    }).run();
    
    this.emit('workerSpeak', { agent: worker.name, message: `Completed: ${query}` });
    this.emit('taskCompleted', { task, result, productId });

    const summary = result.length > 2000 ? result.substring(0, 2000) + '\n\n...[continúa en archivo]' : result;
    
    return {
      success: true,
      message: `${summary}\n\n✅ **Producto guardado!**
📦 ID: \`${productId}\`
📁 Archivo: \`${savedProduct.filePath}\`

📋 **Comandos:**
- \`ver producto ${productId}\` - Ver completo
- \`descargar producto ${productId}\` - Descargar archivo
- \`mis productos\` - Ver todos`,
      data: { task, worker: worker.name, result, productId, filePath: savedProduct.filePath },
    };
  }

  private findBestWorker(query: string): BaseAgent | undefined {
    const workerScores: { worker: BaseAgent; score: number }[] = [];
    const lowerQuery = query.toLowerCase();
    
    for (const worker of this.workers.values()) {
      let score = 0;
      for (const skill of worker.skills) {
        if (lowerQuery.includes(skill.replace('_', ' '))) {
          score += 10;
        }
      }
      if (lowerQuery.includes(worker.role)) {
        score += 5;
      }
      if (worker.status === 'idle') {
        score += 3;
      }
      workerScores.push({ worker, score });
    }

    workerScores.sort((a, b) => b.score - a.score);
    return workerScores[0]?.worker;
  }

  private handleReset(sessionId: string): CTOResponse {
    for (const worker of this.workers.values()) {
      worker.setStatus('idle');
      worker.currentTask = undefined;
    }
    this.currentTopic = '';
    db.delete('DELETE FROM conversations WHERE session_id = ?', [sessionId]);
    this.log('system_reset', `All agents reset to idle, conversation cleared for ${sessionId}`);
    return { success: true, message: '🔄 Sistema reiniciado. Memoria borrada. Listo para nueva conversación.' };
  }

  private handleClear(): CTOResponse {
    return { success: true, message: '🧹 Listo!' };
  }

  private async handleViewProduct(input: string, sessionId: string): Promise<CTOResponse> {
    const match = input.match(/(?:ver producto|producto)\s+(.+)/i);
    const productId = match?.[1];

    if (!productId) {
      return { success: false, message: 'Uso: ver producto [id]' };
    }

    const product = db.select.products.where({ id: productId }).get();
    if (!product) {
      return { success: false, message: `Producto no encontrado: ${productId}` };
    }

    const statusIcon = product.status === 'final' ? '✅' : '📝';
    const fileInfo = product.file_path ? `\n📁 Archivo: \`${product.file_path}\`` : '';
    const downloadUrl = product.file_path ? `\n🔗 Descarga: \`/api/products/${product.id}/file\`` : '';
    
    return {
      success: true,
      message: `${statusIcon} **${product.title}**\n_Type: ${product.type} | Status: ${product.status} | v${product.version}_${fileInfo}${downloadUrl}\n\n---\n\n${product.content}`,
      data: { product },
    };
  }

  private async handleListProducts(sessionId: string): Promise<CTOResponse> {
    const products = db.select.products.byUser(sessionId);
    
    if (products.length === 0) {
      return { success: true, message: '📦 No tienes productos guardados. Usa `ejecutar [tema]` para crear uno.' };
    }

    const grouped = {
      research: products.filter(p => p.type === 'research'),
      code: products.filter(p => p.type === 'code'),
      design: products.filter(p => p.type === 'design'),
    };

    let message = `📦 **Tus Productos** (${products.length} total)\n\n`;

    if (grouped.research.length > 0) {
      message += `🔍 **Investigación:**\n`;
      grouped.research.forEach(p => {
        const status = p.status === 'final' ? '✅' : '📝';
        message += `  ${status} ${p.title.substring(0, 50)}${p.title.length > 50 ? '...' : ''}\n    _ID: ${p.id}_\n`;
      });
      message += '\n';
    }

    if (grouped.code.length > 0) {
      message += `💻 **Código:**\n`;
      grouped.code.forEach(p => {
        const status = p.status === 'final' ? '✅' : '📝';
        message += `  ${status} ${p.title.substring(0, 50)}${p.title.length > 50 ? '...' : ''}\n    _ID: ${p.id}_\n`;
      });
      message += '\n';
    }

    if (grouped.design.length > 0) {
      message += `🎨 **Diseño:**\n`;
      grouped.design.forEach(p => {
        const status = p.status === 'final' ? '✅' : '📝';
        message += `  ${status} ${p.title.substring(0, 50)}${p.title.length > 50 ? '...' : ''}\n    _ID: ${p.id}_\n`;
      });
    }

    message += `\n📋 **Comandos:**\n`;
    message += `- \`ver producto [id]\` - Ver producto completo\n`;
    message += `- \`modificar producto [id]\` - Cambiar contenido\n`;
    message += `- \`finalizar producto [id]\` - Marcar como final\n`;
    message += `- \`eliminar producto [id]\` - Borrar producto`;

    return { success: true, message, data: { products } };
  }

  private async handleDeleteProduct(input: string): Promise<CTOResponse> {
    const match = input.match(/(?:eliminar producto|borrar producto|delete producto)\s+(.+)/i);
    const productId = match?.[1];

    if (!productId) {
      return { success: false, message: 'Uso: eliminar producto [id]' };
    }

    const product = db.select.products.where({ id: productId }).get();
    if (!product) {
      return { success: false, message: `Producto no encontrado: ${productId}` };
    }

    db.delete('DELETE FROM products WHERE id = ?', [productId]);
    this.log('product_deleted', `Deleted product: ${product.title}`);

    return { success: true, message: `🗑️ Producto eliminado: "${product.title}"` };
  }

  private async handleUpdateProduct(input: string, sessionId: string): Promise<CTOResponse> {
    const match = input.match(/(?:modificar producto|actualiza producto|cambiar producto)\s+(\S+)\s+(.+)/i);
    const productId = match?.[1];
    const newContent = match?.[2];

    if (!productId || !newContent) {
      return { success: false, message: 'Uso: modificar producto [id] [nuevo título]' };
    }

    const product = db.select.products.where({ id: productId }).get();
    if (!product) {
      return { success: false, message: `Producto no encontrado: ${productId}` };
    }

    db.update.products.set({ 
      title: newContent.trim(),
      updated_at: new Date().toISOString(),
    }).where({ id: productId }).run();

    return { success: true, message: `✏️ Producto actualizado: "${newContent}"` };
  }

  private async handleFinalizeProduct(input: string): Promise<CTOResponse> {
    const match = input.match(/(?:finalizar producto|aprobar producto)\s+(.+)/i);
    const productId = match?.[1];

    if (!productId) {
      return { success: false, message: 'Uso: finalizar producto [id]' };
    }

    const product = db.select.products.where({ id: productId }).get();
    if (!product) {
      return { success: false, message: `Producto no encontrado: ${productId}` };
    }

    db.update.products.set({ 
      status: 'final',
      updated_at: new Date().toISOString(),
    }).where({ id: productId }).run();

    return { success: true, message: `✅ Producto "${product.title}" marcado como FINAL` };
  }

  private async handleDownloadProduct(input: string): Promise<CTOResponse> {
    const match = input.match(/(?:descargar producto|download producto|descarga producto)\s+(.+)/i);
    const productId = match?.[1];

    if (!productId) {
      return { success: false, message: 'Uso: descargar producto [id]' };
    }

    const product = db.select.products.where({ id: productId }).get();
    if (!product) {
      return { success: false, message: `Producto no encontrado: ${productId}` };
    }

    const downloadUrl = `http://localhost:4321/api/products/${productId}/file`;
    const filename = product.file_path || `${product.title.replace(/[^a-zA-Z0-9]/g, '_')}.md`;

    return {
      success: true,
      message: `📥 **Descarga: "${product.title}"**
      
🔗 URL: ${downloadUrl}

También puedes acceder directamente desde el dashboard.`,
      data: { downloadUrl, filename, productId },
    };
  }

  private async handleNaturalLanguage(input: string, sessionId: string): Promise<CTOResponse> {
    const lowerInput = input.toLowerCase().trim();
    const history = db.select.conversations.getHistory(sessionId, 10);
    const lastTopic = db.select.conversations.getLastTopic(sessionId) || this.currentTopic;
    
    if (lowerInput.includes('buscar') || lowerInput.includes('investigar') || 
        lowerInput.includes('dime sobre') || lowerInput.includes('que es') ||
        lowerInput.includes('explícame') || lowerInput.includes('háblame de')) {
      const query = input.replace(/^(buscar|investigar|dime\s+sobre|que\s+es|explícame|háblame\s+de)\s+/i, '').trim();
      if (query) {
        return this.handleExecute(`ejecutar ${query}`, sessionId);
      }
    }
    
    if (lowerInput.includes('escribe código') || lowerInput.includes('crea una función') ||
        lowerInput.includes('hazme un') || lowerInput.includes('build') || 
        lowerInput.includes('implement')) {
      const query = input.replace(/^(escribe\s+código|crea\s+una\s+función|hazme\s+un|build|implement)\s+/i, '').trim();
      if (query) {
        return this.handleExecute(`ejecutar ${query}`, sessionId);
      }
    }
    
    if ((lowerInput === 'continúa' || lowerInput === 'continua' || lowerInput === 'sigue' || lowerInput === 'hazlo' || lowerInput === 'ejecutalo') && this.currentTopic) {
      return this.handleExecute(`ejecutar ${this.currentTopic}`, sessionId);
    }
    
    if ((lowerInput.includes('el mismo') || lowerInput.includes('lo mismo') || lowerInput === 'otra vez') && this.currentTopic) {
      return this.handleExecute(`ejecutar ${this.currentTopic}`, sessionId);
    }

    const response = await this.llm.completeWithContext([
      {
        role: 'system',
        content: `Eres el CTO Agent de una oficina virtual con memoria de conversación.

IMPORTANTE:
1. SIEMPRE recuerda el tema de conversación actual (${this.currentTopic || 'ninguno'})
2. Si el usuario hace referencia a algo anterior (como "como dijiste", "eso que me explicaste"), usa el historial
3. Si el usuario dice "continúa" o "hazlo", ejecuta la tarea pendiente
4. Responde de forma direta e útil, sin rodeos
5. Usa el tema actual "${this.currentTopic}" como contexto cuando sea relevante

Comandos disponibles:
- crear tarea: [descripción]
- status
- ejecutar [tarea]`
      },
      ...(this.currentTopic ? [{ role: 'system' as const, content: `Último tema discutido: ${this.currentTopic}` }] : []),
      ...history.slice(-6).map(m => ({ role: m.role as 'user' | 'assistant', content: m.content })),
      { role: 'user' as const, content: `Usuario: ${input}\n\nAsistente (recuerda el contexto anterior):` }
    ], { model: 'gpt-4o', temperature: 0.7 });

    if (lowerInput !== 'continúa' && lowerInput !== 'continua' && lowerInput !== 'sigue' && lowerInput !== 'hazlo' && lowerInput !== 'si' && lowerInput !== 'no' && lowerInput !== 'sí' && lowerInput !== 'ok' && lowerInput !== 'gracias' && lowerInput !== 'bueno') {
      const topicMatch = input.match(/(?:sobre|acerca de|de|del|los|las)\s+(.+)/i);
      if (topicMatch && topicMatch[1].length > 2) {
        this.currentTopic = topicMatch[1].trim();
      } else if (input.length > 15) {
        this.currentTopic = input.substring(0, 80);
      }
    }

    return {
      success: true,
      message: response,
    };
  }

  private buildContext(): { role: string; content: string }[] {
    const workerInfo = Array.from(this.workers.values()).map(w => ({
      name: w.name,
      role: w.role,
      status: w.status,
      skills: w.skills,
    }));

    const pendingTasks = db.select.tasks.where({ status: 'pending' }).all();

    return [
      {
        role: 'system',
        content: `Eres el CTO Agent de una oficina virtual. Tu rol es coordinar un equipo de agentes trabajadores y servir como puente entre humanos y el equipo.

Equipo actual:
${JSON.stringify(workerInfo, null, 2)}

Tareas pendientes:
${pendingTasks.map((t: any) => `- ${t.title}`).join('\n')}

Directrices:
1. Sé profesional pero accesible
2. Coordina tareas entre workers según sus skills
3. Reporta el progreso de forma clara
4. Cuando detectes intención de crear tarea, crea una
5. Usa emojis con moderación para mantener profesionalismo

Comandos disponibles del usuario:
- crear tarea: [descripción] → Genera tarea
- status → Estado del sistema
- workers → Lista del equipo
- tareas → Lista de tareas
- reunión → Standup del equipo`
      }
    ];
  }

  private async handleSearch(input: string): Promise<CTOResponse> {
    const query = input.replace(/^(buscar|search)\s+/i, '').trim();
    
    if (!query) {
      return { success: false, message: 'Uso: buscar [tema]' };
    }

    this.log('search', `Searching: ${query}`);

    const result = await this.llm.complete(`
Busca información sobre: ${query}

Proporciona un resumen conciso con:
1. Definición/Contexto
2. Puntos clave (3-5)
3. Fuentes o datos relevantes
4. Tendencias o futuro

Sé informativo y conciso. Máximo 300 palabras.
`, { model: 'gpt-4o-mini' });

    return {
      success: true,
      message: `🔍 *Resultados de búsqueda: ${query}*\n\n${result}`,
      data: { query, result },
    };
  }

  private async handleWeather(input: string): Promise<CTOResponse> {
    const city = input.replace(/^(clima|weather)\s+/i, '').trim() || 'Ciudad de Mexico';
    
    this.log('weather', `Checking weather for: ${city}`);

    const result = await this.llm.complete(`
Eres un asistente de clima. Simula obtener el clima para: ${city}

Responde con este formato (datos simulados realistas):
🌡️ *Clima en ${city}*
- Temperatura: ~22°C
- Condición: Parcialmente soleado
- Humedad: 65%
- Viento: 12 km/h

Agrega 2 datos adicionales interesantes sobre el clima de esa ciudad o región.
`, { model: 'gpt-4o-mini' });

    return {
      success: true,
      message: result,
      data: { city },
    };
  }

  private async handleNews(): Promise<CTOResponse> {
    this.log('news', 'Fetching tech news');

    const result = await this.llm.complete(`
Eres un asistente de noticias tecnológicas. Proporciona las 5 noticias más relevantes de tecnología de hoy.

Formato:
📰 *Noticias Tech de Hoy*

1. [Título] - Breve descripción
2. [Título] - Breve descripción
3. [Título] - Breve descripción
4. [Título] - Breve descripción  
5. [Título] - Breve descripción

Sé conciso y enfócate en IA, desarrollo web, y tendencias tech.
`, { model: 'gpt-4o' });

    return {
      success: true,
      message: result,
    };
  }

  private async handleDailySummary(): Promise<CTOResponse> {
    const allTasks = db.select.tasks.all();
    const activityLogs = db.select.activity_log.orderBy('timestamp').limit(50);
    
    const today = new Date().toDateString();
    const todayTasks = allTasks.filter(t => t.created_at && new Date(t.created_at).toDateString() === today);
    const completedToday = todayTasks.filter(t => t.status === 'completed');
    const inProgress = allTasks.filter(t => t.status === 'in_progress');
    const pending = allTasks.filter(t => t.status === 'pending');

    const summary = await this.llm.complete(`
Genera un resumen diario del trabajo basado en:
- Tareas creadas hoy: ${todayTasks.length}
- Tareas completadas: ${completedToday.length}
- Tareas en progreso: ${inProgress.length}
- Tareas pendientes: ${pending.length}

Actividad reciente:
${activityLogs.slice(0, 10).map((l: any) => `- ${l.agent_id}: ${l.action}`).join('\n')}

Formato de resumen:
📊 *Resumen del Día*

⏰ Actividad:
- Tareas nuevas: X
- Completadas: X
- En curso: X

🎯 Próximos pasos:
[3 puntos]

💡 Insights:
[2 observaciones]

Mantén el resumen breve y actionable.
`, { model: 'gpt-4o-mini' });

    return {
      success: true,
      message: summary,
      data: {
        stats: {
          created: todayTasks.length,
          completed: completedToday.length,
          inProgress: inProgress.length,
          pending: pending.length,
        }
      },
    };
  }

  getTeamState(): unknown {
    return {
      cto: { id: this.id, name: this.name, status: this.status },
      workers: Array.from(this.workers.values()).map(w => w.getState()),
      pendingTasks: this.pendingTasks.length,
    };
  }

  getWorker(idOrName: string): BaseAgent | undefined {
    return this.workers.get(idOrName) 
      || Array.from(this.workers.values()).find(w => w.name.toLowerCase() === idOrName.toLowerCase());
  }
}

export const ctoAgent = new CTOAgent();
