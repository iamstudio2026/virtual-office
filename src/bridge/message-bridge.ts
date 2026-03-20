import { EventEmitter } from 'events';
import { ctoAgent, CTOResponse } from '../agents/cto-agent.js';
import { getTelegramBridge, TelegramBridge } from './telegram.js';
import { llm } from '../utils/llm.js';
import { randomUUID } from 'crypto';
import { db } from '../db/schema.js';

export class MessageBridge extends EventEmitter {
  private telegram: TelegramBridge | null = null;

  constructor() {
    super();
  }

  start(): void {
    this.telegram = getTelegramBridge();
    this.setupHandlers();
    console.log('[Bridge] Message bridge started');
  }

  private setupHandlers(): void {
    if (!this.telegram) return;
    
    this.telegram.on('message', async (msg: { platform: string; from: string; chatId: string; content: string }) => {
      console.log(`[Bridge] Message received: ${JSON.stringify(msg)}`);
      await this.handleIncomingMessage(msg);
    });

    this.telegram.on('command', async (cmd: { command: string; chatId: string; from?: string }) => {
      console.log(`[Bridge] Command received: ${cmd.command}`);
      await this.handleCommand(cmd.command, cmd.chatId, cmd.from);
    });

    this.telegram.on('image', async (img: { platform: string; from: string; chatId: string; imageBase64: string; caption: string; messageId: number }) => {
      console.log(`[Bridge] Image received from ${img.from}`);
      await this.handleImage(img);
    });
  }

  private async handleImage(img: { platform: string; from: string; chatId: string; imageBase64: string; caption: string; messageId: number }): Promise<void> {
    try {
      const description = await llm.completeWithImage(
        img.imageBase64,
        img.caption || 'Describe esta imagen en detalle.'
      );

      const productId = randomUUID();
      const content = `# Análisis de Imagen\n\n**Descripción de la imagen:**\n${description}\n\n---\n\n## Pregunta/Contexto:\n${img.caption}\n\n**Analizado por:** Virtual Office AI Agent\n**Fecha:** ${new Date().toLocaleString()}`;

      db.insert.products.values({
        id: productId,
        title: `Análisis de imagen - ${img.from}`,
        type: 'research',
        content,
        format: 'markdown',
        status: 'draft',
        user_id: img.from,
        parent_task_id: null,
        version: 1,
        created_at: new Date().toISOString(),
      }).run();

      const summary = description.length > 3000 ? description.substring(0, 3000) + '...' : description;
      
      await this.sendResponse('telegram', img.chatId, {
        success: true,
        message: `🖼️ **Análisis de Imagen**\n\n${summary}\n\n💾 Producto guardado: \`${productId}\`\nUsa \`ver producto ${productId}\` para ver el completo.`,
        data: { productId },
      });

      this.emit('imageProcessed', { from: img.from, description, productId });
    } catch (error: any) {
      console.error('[Bridge] Error analyzing image:', error);
      await this.sendResponse('telegram', img.chatId, {
        success: false,
        message: `❌ Error analizando imagen: ${error.message || 'Modelo no soporta visión'}`,
      });
    }
  }

  private async handleIncomingMessage(msg: { platform: string; from: string; chatId: string; content: string }): Promise<void> {
    console.log(`[Bridge] Processing message from ${msg.from}: ${msg.content}`);
    
    try {
      const response = await ctoAgent.processCommand(msg.content, msg.from, msg.platform);
      await this.sendResponse('telegram', msg.chatId, response);
      
      this.emit('messageProcessed', { 
        incoming: msg, 
        response,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      console.error('[Bridge] Error processing message:', error);
      await this.sendResponse('telegram', msg.chatId, { 
        success: false, 
        message: '❌ Error procesando el mensaje' 
      });
    }
  }

  private async handleCommand(command: string, chatId: string, from?: string): Promise<void> {
    console.log(`[Bridge] Processing command: ${command}`);
    try {
      const response = await ctoAgent.processCommand(command, from);
      await this.sendResponse('telegram', chatId, response);
    } catch (error) {
      console.error('[Bridge] Error processing command:', error);
      await this.sendResponse('telegram', chatId, { 
        success: false, 
        message: '❌ Error procesando el comando' 
      });
    }
  }

  private async sendResponse(platform: string, chatId: string, response: CTOResponse): Promise<void> {
    const message = response.message || (response.success ? '✅ Listo' : '❌ Error');
    console.log(`[Bridge] Sending response to ${chatId}: ${message.substring(0, 50)}...`);

    if (this.telegram && (platform === 'telegram' || platform === 'all')) {
      await this.telegram.sendMessage(chatId, message);
    }

    this.emit('responseSent', { platform, chatId, message });
  }

  async broadcastToAllAgents(agentId: string, message: string): Promise<void> {
    ctoAgent.getWorker(agentId)?.speak(message);
  }

  notifyAllWorkers(event: string, data: unknown): void {
    for (const worker of (ctoAgent as unknown as { workers: Map<string, unknown> }).workers.values()) {
      (worker as EventEmitter).emit(event, data);
    }
  }
}

export const messageBridge = new MessageBridge();
