# Virtual Office - AI Agent Ecosystem

Un ecosistema de oficina virtual donde **agentes digitales** trabajan coordinados por un **CTO Agent**, con comunicación a través de **Telegram**.

## Características

- **CTO Agent**: Coordinador central que interpreta comandos y distribuye tareas
- **Workers Agents**: Alpha (Research), Beta (Developer), Gamma (Design)
- **Integración Telegram**: Controla el sistema desde cualquier lugar
- **Dashboard Web**: Visualiza el estado en tiempo real
- **API REST**: Integra con otras herramientas
- **WebSocket**: Updates en tiempo real

## Quick Start

```bash
# 1. Clonar y instalar
npm install

# 2. Configurar variables de entorno
cp .env.example .env
# Editar .env con tus API keys

# 3. Iniciar el servidor
npm run dev
```

## Configuración

### Variables de Entorno (.env)

```env
# OpenAI (requerido para los agentes)
OPENAI_API_KEY=sk-...

# Telegram Bot (opcional pero recomendado)
TELEGRAM_BOT_TOKEN=1234567890:ABCdefGHIjklMNOpqrsTUVwxyz

# Server
PORT=4321
```

### Obtener Token de Telegram

1. Habla con [@BotFather](https://t.me/BotFather) en Telegram
2. Usa `/newbot` para crear un nuevo bot
3. Copia el token que te da
4. Agrega el token a tu `.env`

## Uso

### Comandos del Sistema

Una vez conectado (ver abajo), puedes usar estos comandos:

| Comando | Descripción |
|---------|-------------|
| `crear tarea: [descripción]` | Crear nueva tarea |
| `status` | Ver estado del sistema |
| `workers` | Ver equipo de agentes |
| `tareas` | Lista de tareas |
| `reunión` | Standup del equipo |
| `ping [agente]` | Estado de un agente |
| `asignar [agente] a [tarea]` | Asignar tarea manualmente |

### Ejemplos

```
crear tarea: Investigar competidores en el mercado de fintech
→ El CTO Agent asignará la tarea a Alpha (Research)

status
→ Muestra estado de todos los agentes y tareas

crear tarea: Implementar login con Google OAuth
→ Beta (Developer) recibirá la tarea automáticamente
```

## API Endpoints

```bash
# Estado de la oficina
GET /api/office/state

# Gestionar agentes
GET    /api/agents
GET    /api/agents/:id
PATCH  /api/agents/:id/status

# Gestionar tareas
GET    /api/tasks
POST   /api/tasks
GET    /api/tasks/:id
PATCH  /api/tasks/:id

# Comandos
POST /api/command
Body: { "command": "status", "from": "user" }

# Heartbeat de agente
POST /api/heartbeat
Body: { "worker": "worker-alpha", "state": "working" }

# Actividad
GET /api/activity
GET /api/messages
```

## Dashboard

Abre `dashboard/index.html` en tu navegador o accede a `http://localhost:4321/dashboard/` (si sirves los archivos estáticos).

El dashboard muestra:
- Estado de todos los agentes
- Tareas recientes
- Feed de actividad
- Consola de comandos

## Arquitectura

```
┌─────────────────────────────────────────────────┐
│                   HUMANO                        │
│                 (Tú via Telegram)               │
└─────────────────────────────────────────────────┘
                     ↕
┌─────────────────────────────────────────────────┐
│              MESSAGE BRIDGE                      │
│         (Telegram → Comandos internos)          │
└─────────────────────────────────────────────────┘
                     ↕
┌─────────────────────────────────────────────────┐
│                  CTO AGENT                      │
│    • Interpreta comandos                        │
│    • Coordina workers                           │
│    • Reporta resultados                         │
└─────────────────────────────────────────────────┘
         ↕                    ↕
┌─────────────┐    ┌─────────────┐    ┌─────────────┐
│  Alpha 🔍   │    │  Beta 💻    │    │  Gamma 🎨   │
│  Research   │    │  Developer  │    │  Designer   │
└─────────────┘    └─────────────┘    └─────────────┘
```

## Agregar Nuevos Agentes

```typescript
// src/agents/workers.ts
export class WorkerDelta extends BaseAgent {
  constructor() {
    super({
      id: 'worker-delta',
      name: 'Delta',
      role: 'qa',
      skills: ['testing', 'quality', 'automation'],
      avatar: '🔧',
    });
  }
  // ...
}

// src/agents/cto-agent.ts
// Agregar en initializeWorkers():
const delta = new WorkerDelta();
this.workers.set(delta.id, delta);
```

## WebSocket

Conecta al endpoint `/ws/office` para recibir updates en tiempo real:

```javascript
const ws = new WebSocket('ws://localhost:4321/ws/office');
ws.onmessage = (event) => {
  const data = JSON.parse(event.data);
  console.log(data.type, data.data);
};
```

Eventos:
- `state` - Estado completo del equipo
- `taskCompleted` - Tarea completada
- `workerSpeak` - Un worker habló
- `commandResponse` - Respuesta a comando enviado

## Roadmap

- [x] CTO Agent funcional
- [x] 3 Workers Agents
- [x] Integración Telegram
- [x] Dashboard básico
- [ ] Integración WhatsApp
- [ ] Generación de workspaces con IA
- [ ] UI 3D del Virtual Office
- [ ] Workspaces compartidos
- [ ] Autenticación y usuarios

## Licencia

MIT
