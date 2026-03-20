import { initDatabase, queryAll, queryOne, execute, closeDatabase, saveDatabase } from './client.js';

export interface Agent {
  id: string;
  name: string;
  role: string;
  skills: string | null;
  status: string | null;
  avatar: string | null;
  model: string | null;
  created_at: string | null;
  last_seen: string | null;
}

export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: string | null;
  priority: number | null;
  assigned_to: string | null;
  created_by: string | null;
  created_at: string | null;
  updated_at: string | null;
  completed_at: string | null;
}

export interface Message {
  id: string;
  platform: string;
  from_id: string;
  chat_id: string;
  content: string;
  timestamp: string;
  processed: number | null;
}

export interface ActivityLog {
  id: number;
  agent_id: string | null;
  action: string;
  details: string | null;
  timestamp: string;
}

export interface AgentMemory {
  id: number;
  agent_id: string;
  conversation_id: string | null;
  role: string;
  content: string;
  created_at: string;
}

export interface CommandHistory {
  id: number;
  user_id: string | null;
  platform: string | null;
  command: string;
  response: string | null;
  success: number | null;
  created_at: string;
}

export interface TaskResult {
  id: number;
  task_id: string;
  agent_id: string | null;
  result: string;
  created_at: string;
}

export interface ConversationMessage {
  id: number;
  session_id: string;
  role: 'user' | 'assistant';
  content: string;
  context?: string | null;
  created_at: string;
}

export interface Product {
  id: string;
  title: string;
  type: string;
  content: string;
  format: string;
  status: string;
  user_id: string | null;
  parent_task_id: string | null;
  version: number;
  file_path: string | null;
  created_at: string;
  updated_at: string | null;
}

function mapAgent(row: Record<string, any>): Agent {
  return {
    id: row.id as string,
    name: row.name as string,
    role: row.role as string,
    skills: row.skills as string | null,
    status: row.status as string | null,
    avatar: row.avatar as string | null,
    model: row.model as string | null,
    created_at: row.created_at as string | null,
    last_seen: row.last_seen as string | null,
  };
}

function mapTask(row: Record<string, any>): Task {
  return {
    id: row.id as string,
    title: row.title as string,
    description: row.description as string | null,
    status: row.status as string | null,
    priority: row.priority as number | null,
    assigned_to: row.assigned_to as string | null,
    created_by: row.created_by as string | null,
    created_at: row.created_at as string | null,
    updated_at: row.updated_at as string | null,
    completed_at: row.completed_at as string | null,
  };
}

function mapActivityLog(row: Record<string, any>): ActivityLog {
  return {
    id: row.id as number,
    agent_id: row.agent_id as string | null,
    action: row.action as string,
    details: row.details as string | null,
    timestamp: row.timestamp as string,
  };
}

export const db = {
  select: {
    agents: {
      all(): Agent[] {
        return queryAll('SELECT * FROM agents').map(mapAgent);
      },
      where(condition: Record<string, any>): Agent | undefined {
        const col = Object.keys(condition)[0];
        const val = Object.values(condition)[0];
        const row = queryOne(`SELECT * FROM agents WHERE ${col} = ?`, [val]);
        return row ? mapAgent(row) : undefined;
      },
    },
    tasks: {
      all(): Task[] {
        return queryAll('SELECT * FROM tasks ORDER BY created_at DESC').map(mapTask);
      },
      where(condition: Record<string, any>): { get(): Task | undefined; all(): Task[] } {
        const col = Object.keys(condition)[0];
        const val = Object.values(condition)[0];
        return {
          get(): Task | undefined {
            const row = queryOne(`SELECT * FROM tasks WHERE ${col} = ? LIMIT 1`, [val]);
            return row ? mapTask(row) : undefined;
          },
          all(): Task[] {
            return queryAll(`SELECT * FROM tasks WHERE ${col} = ?`, [val]).map(mapTask);
          },
        };
      },
      orderBy(_col: any) {
        return {
          limit: (n: number): Task[] => {
            return queryAll(`SELECT * FROM tasks ORDER BY created_at DESC LIMIT ?`, [n]).map(mapTask);
          },
        };
      },
    },
    messages: {
      all(): Message[] {
        return queryAll('SELECT * FROM messages ORDER BY timestamp DESC').map(row => ({
          id: row.id as string,
          platform: row.platform as string,
          from_id: row.from_id as string,
          chat_id: row.chat_id as string,
          content: row.content as string,
          timestamp: row.timestamp as string,
          processed: row.processed as number | null,
        }));
      },
      orderBy(_col: any) {
        return {
          limit: (n: number) => {
            return queryAll('SELECT * FROM messages ORDER BY timestamp DESC LIMIT ?', [n]).map(row => ({
              id: row.id as string,
              platform: row.platform as string,
              from_id: row.from_id as string,
              chat_id: row.chat_id as string,
              content: row.content as string,
              timestamp: row.timestamp as string,
              processed: row.processed as number | null,
            }));
          },
        };
      },
    },
    activity_log: {
      all(): ActivityLog[] {
        return queryAll('SELECT * FROM activity_log ORDER BY timestamp DESC').map(row => ({
          id: row.id as number,
          agent_id: row.agent_id as string | null,
          action: row.action as string,
          details: row.details as string | null,
          timestamp: row.timestamp as string,
        }));
      },
      orderBy(_col: any) {
        return {
          limit: (n: number): ActivityLog[] => {
            return queryAll('SELECT * FROM activity_log ORDER BY timestamp DESC LIMIT ?', [n]).map(row => ({
              id: row.id as number,
              agent_id: row.agent_id as string | null,
              action: row.action as string,
              details: row.details as string | null,
              timestamp: row.timestamp as string,
            }));
          },
        };
      },
    },
    agent_memory: {
      getByAgent: (agentId: string): AgentMemory[] => {
        return queryAll('SELECT * FROM agent_memory WHERE agent_id = ? ORDER BY created_at ASC', [agentId]).map(row => ({
          id: row.id as number,
          agent_id: row.agent_id as string,
          conversation_id: row.conversation_id as string | null,
          role: row.role as string,
          content: row.content as string,
          created_at: row.created_at as string,
        }));
      },
      add: (agentId: string, role: string, content: string, conversationId?: string) => {
        execute('INSERT INTO agent_memory (agent_id, conversation_id, role, content) VALUES (?, ?, ?, ?)', 
          [agentId, conversationId || null, role, content]);
      },
      clear: (agentId: string) => {
        execute('DELETE FROM agent_memory WHERE agent_id = ?', [agentId]);
      },
    },
    command_history: {
      all(): CommandHistory[] {
        return queryAll('SELECT * FROM command_history ORDER BY created_at DESC').map(row => ({
          id: row.id as number,
          user_id: row.user_id as string | null,
          platform: row.platform as string | null,
          command: row.command as string,
          response: row.response as string | null,
          success: row.success as number | null,
          created_at: row.created_at as string,
        }));
      },
      add: (command: string, response: string, success: boolean, userId?: string, platform?: string) => {
        execute('INSERT INTO command_history (user_id, platform, command, response, success) VALUES (?, ?, ?, ?, ?)',
          [userId || null, platform || null, command, response, success ? 1 : 0]);
      },
    },
    task_results: {
      getByTask: (taskId: string): TaskResult[] => {
        return queryAll('SELECT * FROM task_results WHERE task_id = ? ORDER BY created_at ASC', [taskId]).map(row => ({
          id: row.id as number,
          task_id: row.task_id as string,
          agent_id: row.agent_id as string | null,
          result: row.result as string,
          created_at: row.created_at as string,
        }));
      },
      add: (taskId: string, agentId: string, result: string) => {
        execute('INSERT INTO task_results (task_id, agent_id, result) VALUES (?, ?, ?)', [taskId, agentId, result]);
      },
    },
    conversations: {
      getHistory: (sessionId: string, limit: number = 20): ConversationMessage[] => {
        return queryAll('SELECT * FROM conversations WHERE session_id = ? ORDER BY created_at ASC LIMIT ?', [sessionId, limit]).map(row => ({
          id: row.id as number,
          session_id: row.session_id as string,
          role: row.role as 'user' | 'assistant',
          content: row.content as string,
          context: row.context as string | null,
          created_at: row.created_at as string,
        }));
      },
      getLastTopic: (sessionId: string): string | null => {
        const row = queryOne('SELECT context FROM conversations WHERE session_id = ? ORDER BY created_at DESC LIMIT 1', [sessionId]);
        return row?.context as string | null || null;
      },
    },
    products: {
      all(): Product[] {
        return queryAll('SELECT * FROM products ORDER BY created_at DESC').map(row => ({
          id: row.id as string,
          title: row.title as string,
          type: row.type as string,
          content: row.content as string,
          format: row.format as string,
          status: row.status as string,
          user_id: row.user_id as string | null,
          parent_task_id: row.parent_task_id as string | null,
          version: row.version as number,
          file_path: row.file_path as string | null,
          created_at: row.created_at as string,
          updated_at: row.updated_at as string | null,
        }));
      },
      byUser: (userId: string): Product[] => {
        return queryAll('SELECT * FROM products WHERE user_id = ? ORDER BY created_at DESC', [userId]).map(row => ({
          id: row.id as string,
          title: row.title as string,
          type: row.type as string,
          content: row.content as string,
          format: row.format as string,
          status: row.status as string,
          user_id: row.user_id as string | null,
          parent_task_id: row.parent_task_id as string | null,
          version: row.version as number,
          file_path: row.file_path as string | null,
          created_at: row.created_at as string,
          updated_at: row.updated_at as string | null,
        }));
      },
      where: (condition: Record<string, any>): { get(): Product | undefined; all(): Product[] } => {
        const col = Object.keys(condition)[0];
        const val = Object.values(condition)[0];
        return {
          get(): Product | undefined {
            const row = queryOne(`SELECT * FROM products WHERE ${col} = ? LIMIT 1`, [val]);
            return row ? {
              id: row.id as string,
              title: row.title as string,
              type: row.type as string,
              content: row.content as string,
              format: row.format as string,
              status: row.status as string,
              user_id: row.user_id as string | null,
              parent_task_id: row.parent_task_id as string | null,
              version: row.version as number,
              file_path: row.file_path as string | null,
              created_at: row.created_at as string,
              updated_at: row.updated_at as string | null,
            } : undefined;
          },
          all(): Product[] {
            return queryAll(`SELECT * FROM products WHERE ${col} = ?`, [val]).map(row => ({
              id: row.id as string,
              title: row.title as string,
              type: row.type as string,
              content: row.content as string,
              format: row.format as string,
              status: row.status as string,
              user_id: row.user_id as string | null,
              parent_task_id: row.parent_task_id as string | null,
              version: row.version as number,
              file_path: row.file_path as string | null,
              created_at: row.created_at as string,
              updated_at: row.updated_at as string | null,
            }));
          },
        };
      },
    },
  },
  insert: {
    conversations: {
      add: (sessionId: string, role: 'user' | 'assistant', content: string, context?: string) => {
        execute('INSERT INTO conversations (session_id, role, content, context) VALUES (?, ?, ?, ?)', 
          [sessionId, role, content, context || null]);
      },
    },
    products: {
      values: (data: Partial<Product>) => ({
        run: () => {
          const cols = Object.keys(data);
          const vals = Object.values(data);
          const placeholders = cols.map(() => '?').join(', ');
          execute(`INSERT INTO products (${cols.join(', ')}) VALUES (${placeholders})`, vals as any[]);
        },
      }),
    },
    agents: {
      values: (data: Partial<Agent>) => ({
        run: () => {
          const cols = Object.keys(data);
          const vals = Object.values(data);
          const placeholders = cols.map(() => '?').join(', ');
          execute(`INSERT INTO agents (${cols.join(', ')}) VALUES (${placeholders})`, vals as any[]);
        },
      }),
    },
    tasks: {
      values: (data: Partial<Task>) => ({
        run: () => {
          const cols = Object.keys(data);
          const vals = Object.values(data);
          const placeholders = cols.map(() => '?').join(', ');
          execute(`INSERT INTO tasks (${cols.join(', ')}) VALUES (${placeholders})`, vals as any[]);
        },
      }),
    },
    messages: {
      values: (data: Partial<Message>) => ({
        run: () => {
          const cols = Object.keys(data);
          const vals = Object.values(data);
          const placeholders = cols.map(() => '?').join(', ');
          execute(`INSERT INTO messages (${cols.join(', ')}) VALUES (${placeholders})`, vals as any[]);
        },
      }),
    },
    activity_log: {
      values: (data: Partial<ActivityLog>) => ({
        run: () => {
          const cols = Object.keys(data);
          const vals = Object.values(data);
          const placeholders = cols.map(() => '?').join(', ');
          execute(`INSERT INTO activity_log (${cols.join(', ')}) VALUES (${placeholders})`, vals as any[]);
        },
      }),
    },
  },
  update: {
    agents: {
      set: (data: Record<string, any>) => ({
        where: (condition: Record<string, any>) => ({
          run: () => {
            const sets = Object.keys(data).map(k => `${k} = ?`).join(', ');
            const vals = Object.values(data);
            const col = Object.keys(condition)[0];
            const val = Object.values(condition)[0];
            execute(`UPDATE agents SET ${sets} WHERE ${col} = ?`, [...vals as any[], val]);
          },
        }),
      }),
    },
    tasks: {
      set: (data: Record<string, any>) => ({
        where: (condition: Record<string, any>) => ({
          run: () => {
            const sets = Object.keys(data).map(k => `${k} = ?`).join(', ');
            const vals = Object.values(data);
            const col = Object.keys(condition)[0];
            const val = Object.values(condition)[0];
            execute(`UPDATE tasks SET ${sets} WHERE ${col} = ?`, [...vals as any[], val]);
          },
        }),
      }),
    },
    products: {
      set: (data: Record<string, any>) => ({
        where: (condition: Record<string, any>) => ({
          run: () => {
            const sets = Object.keys(data).map(k => `${k} = ?`).join(', ');
            const vals = Object.values(data);
            const col = Object.keys(condition)[0];
            const val = Object.values(condition)[0];
            execute(`UPDATE products SET ${sets} WHERE ${col} = ?`, [...vals as any[], val]);
          },
        }),
      }),
    },
  },
  delete: (sql: string, params: any[] = []) => {
    execute(sql, params);
  },
};

export { initDatabase, closeDatabase, saveDatabase };
