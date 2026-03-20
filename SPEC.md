# Virtual Office Ecosystem - Especificación Técnica

## 1. Concepto & Visión

Un ecosistema de oficina virtual donde **agentes digitales** (trabajadores virtuales) operan en un espacio 3D compartido, coordinados por un **CTO Agent** central. La comunicación humana se realiza a través de **WhatsApp** y **Telegram**, funcionando como puente entre humanos y el equipo de agentes. El sistema elimina la necesidad de orquestación manual — los agentes colaboran entre sí y responden a comandos humanos de forma natural.

**Personalidad:** Profesional pero accesible. Como Slack se encontró con una simulación de Los Sims, donde los agentes realmente *trabajan* y no solo muestran estados.

---

## 2. Design Language

### Aesthetic Direction
Inspiración: Lo-fi productivity meets sci-fi command center. Interfaz oscura con acentos de neón que indican actividad. Los agentes tienen avatares distintivos con expresiones claras.

### Color Palette
```
Primary:        #6366F1 (Indigo vibrante - acciones principales)
Secondary:      #1E1E2E (Slate profundo - fondo)
Accent Green:   #22C55E (Actividad/online)
Accent Amber:   #F59E0B (Pensando/trabajando)
Accent Red:     #EF4444 (Error/alerta)
Text Primary:   #F8FAFC
Text Muted:     #94A3B8
Surface:        #27273A
```

### Typography
- **Headings:** JetBrains Mono (monospace, técnico)
- **Body:** Inter (legible, moderno)
- **Code/Status:** Fira Code

### Spatial System
- Grid base: 8px
- Cards: 16px padding, 12px border-radius
- Gaps estándar: 16px entre elementos, 24px entre secciones

### Motion Philosophy
- Transiciones suaves: 200ms ease-out para UI
- Pulso sutil en elementos "vivo" (agentes activos)
- Slide-in para notificaciones: 300ms cubic-bezier
- Sin animaciones excesivas — productividad > espectáculo

---

## 3. Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        HUMANO (Tú)                               │
│                    ↕ WhatsApp / Telegram                         │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                     MESSAGE BRIDGE                               │
│           (WhatsApp/Telegram → Internal Events)                  │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                      CTO AGENT                                   │
│   • Recibe comandos humanos                                     │
│   • Planifica y distribuye tareas                               │
│   • Supervisa progreso de agentes                               │
│   • Reporta resultados                                          │
└─────────────────────────────────────────────────────────────────┘
                              │
            ┌─────────────────┼─────────────────┐
            ▼                 ▼                 ▼
┌───────────────┐   ┌───────────────┐   ┌───────────────┐
│  AGENT ALPHA  │   │  AGENT BETA   │   │  AGENT GAMMA  │
│  (Research)   │   │  (Dev)        │   │  (Design)     │
└───────────────┘   └───────────────┘   └───────────────┘
            │                 │                 │
            └─────────────────┴─────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                     VIRTUAL OFFICE                               │
│          (Espacio 3D/Dashboard con estado en tiempo real)        │
└─────────────────────────────────────────────────────────────────┘
```

---

## 4. Core Components

### 4.1 Message Bridge (WhatsApp/Telegram)

**WhatsApp Integration:**
- Protocolo: Baileys (WhatsApp Web JS)
- QR Code authentication inicial
- Session persistence en Redis/DB
- Soporte para: texto, imágenes, archivos

**Telegram Integration:**
- Bot API via polling o webhook
- Comandos slash: `/start`, `/status`, `/task`, `/agents`
- Inline keyboards para acciones rápidas
- Grupos y canales soportados

**Unified Message Format:**
```typescript
interface UnifiedMessage {
  id: string;
  platform: 'whatsapp' | 'telegram';
  from: string;          // User ID
  chatId: string;
  content: string;
  timestamp: Date;
  attachments?: Attachment[];
}
```

### 4.2 CTO Agent (Coordinador Central)

**Responsabilidades:**
1. **Interpretar comandos** humanos y convertirlos en tareas
2. **Asignar tareas** al agente apropiado según skills
3. **Monitorear progreso** y redistribuir si hay bloqueo
4. **Reportar resultados** al humano solicitante
5. **Gestionar prioridades** y dependencias

**Memoria de Proyecto:**
```typescript
interface ProjectMemory {
  currentTasks: Task[];
  completedTasks: Task[];
  agentStates: Map<string, AgentState>;
  decisions: Decision[];
  context: string;  // Resumen del estado actual
}
```

**Comandos reconocidos:**
- `crear tarea: [descripción]` → Genera nueva tarea
- `status` → Reporte general del sistema
- `asignar [agente] a [tarea]` → Reasignación manual
- `ping [agente]` → Estado de un agente específico
- `reunión` → Inicia standup con todos los agentes

### 4.3 Worker Agents

**Estructura base de cada agente:**
```typescript
interface WorkerAgent {
  id: string;
  name: string;
  role: 'research' | 'dev' | 'design' | 'qa' | 'support';
  skills: string[];
  status: 'idle' | 'working' | 'thinking' | 'blocked' | 'offline';
  currentTask?: Task;
  tools: Tool[];
  memory: AgentMemory;
}
```

**Agentes pre-configurados:**
1. **Alpha (Research)**
   - Skills: web scraping, análisis de datos, síntesis de información
   - Tools: browser automation, API calls, file processing

2. **Beta (Developer)**
   - Skills: code generation, debugging, git operations
   - Tools: shell, file system, code execution

3. **Gamma (Designer)**
   - Skills: image generation, layout, UI feedback
   - Tools: image generation API, design tools

4. **Delta (QA)**
   - Skills: testing, validation, quality metrics
   - Tools: test runners, validators

### 4.4 Virtual Office Dashboard

**Vista principal:**
- Grid de agentes con avatares animados
- Status en tiempo real (emoji + texto)
- Tarea actual y progreso
- Log de actividad reciente
- Chat interno de agentes (peer-to-peer)

**Vista de workspace:**
- Workspaces privados o compartidos
- Archivos compartidos
- Pizarra colaborativa
- Terminal compartido

---

## 5. Data Model

### Database Schema (SQLite para desarrollo, PostgreSQL para producción)

```sql
-- Agentes en el sistema
CREATE TABLE agents (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  skills TEXT,  -- JSON array
  status TEXT DEFAULT 'offline',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_seen DATETIME
);

-- Tareas del sistema
CREATE TABLE tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT DEFAULT 'pending',  -- pending, in_progress, completed, blocked
  priority INTEGER DEFAULT 5,
  assigned_to TEXT REFERENCES agents(id),
  created_by TEXT,  -- humano o agente
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME,
  completed_at DATETIME
);

-- Workspaces
CREATE TABLE workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT DEFAULT 'private',  -- private, shared
  config TEXT,  -- JSON con configuración
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Mensajes (historial)
CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  from_id TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  content TEXT NOT NULL,
  timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
  processed BOOLEAN DEFAULT FALSE
);

-- Actividad log
CREATE TABLE activity_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent_id TEXT REFERENCES agents(id),
  action TEXT NOT NULL,
  details TEXT,
  timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

---

## 6. API Endpoints

### Agent Management
```
GET    /api/agents              → Lista todos los agentes
GET    /api/agents/:id          → Detalle de un agente
POST   /api/agents               → Crear nuevo agente
PATCH  /api/agents/:id/status    → Actualizar status
DELETE /api/agents/:id           → Eliminar agente
```

### Task Management
```
GET    /api/tasks               → Lista tareas (con filtros)
POST   /api/tasks               → Crear tarea
GET    /api/tasks/:id           → Detalle de tarea
PATCH  /api/tasks/:id           → Actualizar tarea
DELETE /api/tasks/:id           → Eliminar tarea
```

### Communication
```
POST   /api/heartbeat           → Heartbeat de agente
POST   /api/act                 → Enviar acción (speak, move, etc)
POST   /api/message/send        → Enviar mensaje por WhatsApp/Telegram
GET    /api/messages            → Historial de mensajes
```

### Virtual Office
```
GET    /api/office/state        → Estado actual de la oficina
POST   /api/office/action      → Ejecutar acción en la oficina
WS     /ws/office               → WebSocket para updates en tiempo real
```

---

## 7. Tech Stack

### Backend
- **Runtime:** Node.js 20+
- **Framework:** Fastify (o Express si se prefiere)
- **Language:** TypeScript
- **Database:** SQLite (dev) / PostgreSQL (prod)
- **ORM:** Drizzle o Prisma

### Messaging
- **WhatsApp:** Baileys (@whiskeysockets/baileys)
- **Telegram:** node-telegram-bot-api

### AI/Agents
- **LLM:** OpenAI GPT-4 / Claude API (configurable)
- **Agent Framework:** Custom con prompt engineering
- **Tool Execution:** Sandboxed shell execution

### Frontend (Dashboard)
- **Framework:** React 18+ o Svelte
- **Real-time:** Socket.io o native WebSocket
- **Styling:** Tailwind CSS

---

## 8. Project Structure

```
virtual-office/
├── src/
│   ├── agents/
│   │   ├── cto-agent.ts         # CTO principal
│   │   ├── base-agent.ts        # Clase base para workers
│   │   ├── worker-alpha.ts      # Research agent
│   │   ├── worker-beta.ts       # Dev agent
│   │   └── worker-gamma.ts      # Design agent
│   ├── bridge/
│   │   ├── message-bridge.ts    # Handler unificado
│   │   ├── whatsapp.ts          # Integración WhatsApp
│   │   └── telegram.ts          # Integración Telegram
│   ├── office/
│   │   ├── office-engine.ts     # Motor de oficina virtual
│   │   ├── workspace.ts         # Gestión de workspaces
│   │   └── activity-logger.ts   # Logging de actividad
│   ├── api/
│   │   ├── routes/
│   │   │   ├── agents.ts
│   │   │   ├── tasks.ts
│   │   │   └── office.ts
│   │   └── server.ts
│   ├── db/
│   │   ├── schema.ts
│   │   ├── migrations/
│   │   └── client.ts
│   ├── utils/
│   │   ├── llm.ts               # Cliente LLM unificado
│   │   └── tools.ts             # Herramientas disponibles
│   └── index.ts
├── dashboard/
│   ├── src/
│   │   ├── App.tsx
│   │   ├── components/
│   │   └── pages/
│   └── package.json
├── package.json
├── tsconfig.json
├── .env.example
└── README.md
```

---

## 9. Quickstart Commands

```bash
# Crear nuevo workspace de oficina
npx create-virtual-office

# Iniciar en modo desarrollo
npm run dev

# Conectar WhatsApp (genera QR)
npm run whatsapp:connect

# Generar workspace desde prompt
npm run generate -- --prompt "oficina de startup tecnológica"
```

---

## 10. Security Considerations

1. **Sesiones de WhatsApp** encriptadas y almacenadas de forma segura
2. **API keys** nunca en código, siempre en variables de entorno
3. **Sandboxing** para ejecución de código de agentes
4. **Rate limiting** en todos los endpoints
5. **Autenticación** para dashboard (futuro: OAuth)

---

## 11. MVP Scope (v1.0)

### Incluido:
- ✅ CTO Agent funcional con comandos básicos
- ✅ 2 Worker Agents (Alpha, Beta)
- ✅ Integración Telegram Bot
- ✅ Dashboard básico con estado de agentes
- ✅ Sistema de tareas simple
- ✅ API REST completa
- ✅ WebSocket para real-time

### Post-v1.0:
- WhatsApp integration
- Generación de workspaces con IA
- Workspace compartido (multi-humano)
- Más tipos de agentes
- UI 3D del Virtual Office
