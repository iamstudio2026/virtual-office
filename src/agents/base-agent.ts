import { EventEmitter } from 'events';
import { db } from '../db/schema.js';
import { LLMClient } from '../utils/llm.js';
import { randomUUID } from 'crypto';

export type AgentStatus = 'idle' | 'working' | 'thinking' | 'blocked' | 'offline';
export type AgentRole = 'cto' | 'research' | 'dev' | 'design' | 'qa' | 'support';

export interface AgentConfig {
  id: string;
  name: string;
  role: AgentRole;
  skills: string[];
  avatar?: string;
  model?: string;
  temperature?: number;
}

export interface Task {
  id: string;
  title: string;
  description?: string;
  status: 'pending' | 'in_progress' | 'completed' | 'blocked';
  priority: number;
  assignedTo?: string;
  createdBy?: string;
}

export interface Tool {
  name: string;
  description: string;
  execute: (args: Record<string, unknown>) => Promise<string>;
}

export abstract class BaseAgent extends EventEmitter {
  public id: string;
  public name: string;
  public role: AgentRole;
  public skills: string[];
  public avatar: string;
  public status: AgentStatus = 'idle';
  public currentTask?: Task;
  public tools: Tool[] = [];
  protected llm: LLMClient;
  protected memory: { role: string; content: string }[] = [];
  protected conversationId: string = randomUUID();
  protected model: string;
  protected temperature: number;

  constructor(config: AgentConfig) {
    super();
    this.id = config.id;
    this.name = config.name;
    this.role = config.role;
    this.skills = config.skills;
    this.avatar = config.avatar || this.getDefaultAvatar();
    this.model = config.model || 'gpt-4o-mini';
    this.temperature = config.temperature || 0.7;
    this.llm = new LLMClient();
    this.initializeTools();
  }

  protected abstract getDefaultAvatar(): string;
  protected abstract initializeTools(): void;
  protected abstract getSystemPrompt(): string;

  async workOnTask(task: Task): Promise<string> {
    await this.assignTask(task);
    this.speak(`Starting work on: ${task.title}`);
    this.log('executing_task', `Working on: ${task.title}`);
    
    const steps = this.getTaskSteps();
    
    let fullResult = `# Ejecución de Tarea: ${task.title}\n\n`;
    fullResult += `**Agent:** ${this.name}\n`;
    fullResult += `**Fecha:** ${new Date().toLocaleString()}\n\n`;
    fullResult += `## Pasos ejecutados:\n\n`;
    
    for (let i = 0; i < steps.length; i++) {
      this.speak(`Step ${i + 1}/${steps.length}: ${steps[i].name}`);
      this.log('task_step', `Executing: ${steps[i].name}`);
      
      try {
        const stepResult = await this.think(steps[i].prompt);
        fullResult += `### ${i + 1}. ${steps[i].name}\n\n${stepResult}\n\n---\n\n`;
        
        db.select.task_results.add(task.id, this.id, `[${steps[i].name}]: ${stepResult}`);
        
        await this.saveToMemory('system', `TASK_STEP_${i + 1}: ${steps[i].name} - Resultado guardado`);
        
      } catch (error) {
        fullResult += `### ${i + 1}. ${steps[i].name}\n\n❌ Error: ${error}\n\n---\n\n`;
        this.log('task_error', `Error in step ${steps[i].name}: ${error}`);
      }
    }
    
    fullResult += `## Resultado Final\n\n`;
    const conclusion = await this.think(`
Based on the task execution steps above for: "${task.title}"

Provide a clear conclusion with:
1. What was accomplished
2. Key findings or results
3. Any recommendations

Be specific and factual. Do not invent information.
`);
    fullResult += conclusion;
    
    await this.completeTask(fullResult);
    this.speak(`Completed: ${task.title}`);
    this.log('task_completed', `Task completed: ${task.title}`);
    
    return fullResult;
  }

  protected abstract getTaskSteps(): { name: string; prompt: string }[];

  async initialize(): Promise<void> {
    await this.registerInDatabase();
    await this.loadMemory();
    this.setStatus('idle');
    this.log('initialized', `Agent ${this.name} initialized`);
  }

  private async loadMemory(): Promise<void> {
    const savedMemory = db.select.agent_memory.getByAgent(this.id);
    this.memory = savedMemory.map(m => ({ role: m.role, content: m.content }));
    this.log('memory_loaded', `Loaded ${this.memory.length} memories`);
  }

  protected async saveToMemory(role: string, content: string): Promise<void> {
    this.memory.push({ role, content });
    db.select.agent_memory.add(this.id, role, content, this.conversationId);
    
    if (this.memory.length > 100) {
      this.memory = this.memory.slice(-100);
    }
  }

  protected async registerInDatabase(): Promise<void> {
    const existing = db.select.agents.where({ id: this.id });
    if (!existing) {
      db.insert.agents.values({
        id: this.id,
        name: this.name,
        role: this.role,
        skills: JSON.stringify(this.skills),
        status: this.status,
        avatar: this.avatar,
        model: this.model,
        created_at: new Date().toISOString(),
      }).run();
    }
  }

  async heartbeat(state?: string): Promise<void> {
    if (state) {
      this.status = state as AgentStatus;
    }
    db.update.agents.set({ status: this.status, last_seen: new Date().toISOString() }).where({ id: this.id }).run();
    this.emit('heartbeat', { status: this.status, task: this.currentTask });
  }

  setStatus(status: AgentStatus): void {
    this.status = status;
    this.emit('statusChange', status);
  }

  async assignTask(task: Task): Promise<void> {
    this.currentTask = task;
    this.setStatus('working');
    db.update.tasks.set({ 
      assigned_to: this.id, 
      status: 'in_progress', 
      updated_at: new Date().toISOString() 
    }).where({ id: task.id }).run();
    this.log('task_assigned', `Assigned task: ${task.title}`);
    this.emit('taskAssigned', task);
  }

  async completeTask(result: string): Promise<void> {
    if (this.currentTask) {
      db.update.tasks.set({ 
        status: 'completed', 
        completed_at: new Date().toISOString() 
      }).where({ id: this.currentTask.id }).run();
      this.log('task_completed', `Completed: ${this.currentTask.title}`);
      this.emit('taskCompleted', { task: this.currentTask, result });
      this.currentTask = undefined;
      this.setStatus('idle');
    }
  }

  async think(prompt: string): Promise<string> {
    this.setStatus('thinking');
    this.emit('thinking', prompt);
    
    await this.saveToMemory('user', prompt);
    
    const context = this.buildContext();
    
    const response = await this.llm.completeWithContext(context, {
      model: this.model,
      temperature: this.temperature,
    });

    await this.saveToMemory('assistant', response);
    
    this.setStatus(this.currentTask ? 'working' : 'idle');
    
    return response;
  }

  protected buildContext(): { role: string; content: string }[] {
    const systemPrompt = this.getSystemPromptWithInstructions();
    const context: { role: string; content: string }[] = [
      { role: 'system', content: systemPrompt },
    ];
    
    for (const msg of this.memory.slice(-20)) {
      context.push({ role: msg.role, content: msg.content });
    }
    
    return context;
  }

  protected abstract getSystemPromptWithInstructions(): string;

  log(action: string, details: string): void {
    const logEntry = `[${this.name}] ${action}: ${details}`;
    console.log(`\x1b[36m${logEntry}\x1b[0m`);
    db.insert.activity_log.values({
      agent_id: this.id,
      action,
      details,
      timestamp: new Date().toISOString(),
    }).run();
    this.emit('log', { action, details, timestamp: new Date() });
  }

  speak(message: string): void {
    this.emit('speak', { agent: this.name, message });
  }

  async act(action: { type: string; [key: string]: unknown }): Promise<void> {
    this.emit('act', { agent: this.id, action });
  }

  getState(): { id: string; name: string; role: string; status: string; currentTask?: Task; avatar: string } {
    return {
      id: this.id,
      name: this.name,
      role: this.role,
      status: this.status,
      currentTask: this.currentTask,
      avatar: this.avatar,
    };
  }
}
