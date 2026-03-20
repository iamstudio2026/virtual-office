import TelegramBot from 'node-telegram-bot-api';
import { EventEmitter } from 'events';
import { db } from '../db/schema.js';
import { randomUUID } from 'crypto';
import https from 'https';
import http from 'http';
import { URL } from 'url';

export interface TelegramConfig {
  token: string;
}

async function downloadFile(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const protocol = url.startsWith('https') ? https : http;
    protocol.get(url, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        const buffer = Buffer.concat(chunks);
        resolve(buffer.toString('base64'));
      });
      res.on('error', reject);
    }).on('error', reject);
  });
}

export class TelegramBridge extends EventEmitter {
  private bot: TelegramBot | null = null;
  private isConnected = false;
  private adminChatId?: string;
  private botToken?: string;

  constructor(token?: string) {
    super();
    const botToken = token || process.env.TELEGRAM_BOT_TOKEN;
    if (!botToken) {
      console.warn('[Telegram] No token provided. Telegram integration disabled.');
      return;
    }
    this.botToken = botToken;
    this.bot = new TelegramBot(botToken, { polling: true });
    this.setupHandlers();
  }

  private setupHandlers(): void {
    if (!this.bot) return;

    this.bot.on('message', async (msg) => {
      if (!msg.text && !msg.caption) return;
      if (msg.text?.startsWith('/')) {
        await this.handleCommand(msg);
      } else {
        await this.handleMessage(msg);
      }
    });

    this.bot.on('callback_query', (query) => {
      this.emit('callback', query);
      this.bot?.answerCallbackQuery(query.id);
    });

    this.bot.on('polling_error', (error) => {
      console.error('[Telegram] Polling error:', error.message);
    });

    this.bot.on('webhook_error', (error) => {
      console.error('[Telegram] Webhook error:', error.message);
    });

    this.isConnected = true;
    console.log('[Telegram] Bot connected and polling...');
  }

  private async handleCommand(msg: TelegramBot.Message): Promise<void> {
    const command = msg.text?.split(' ')[0]?.toLowerCase();
    
    switch (command) {
      case '/start':
        await this.bot?.sendMessage(msg.chat.id, 
          `🤖 *Virtual Office Bot*\n\n` +
          `Bienvenido al sistema de oficina virtual.\n\n` +
          `Comandos disponibles:\n` +
          `• /status - Estado del sistema\n` +
          `• /workers - Ver equipo de agentes\n` +
          `• /tasks - Lista de tareas\n` +
          `• /help - Ver todos los comandos\n\n` +
          `O simplemente escribe lo que necesitas.`,
          { parse_mode: 'Markdown' }
        );
        this.adminChatId = msg.chat.id.toString();
        break;

      case '/status':
        this.emit('command', { command: 'status', chatId: msg.chat.id.toString(), from: msg.from?.username });
        break;

      case '/workers':
        this.emit('command', { command: 'workers', chatId: msg.chat.id.toString(), from: msg.from?.username });
        break;

      case '/tasks':
        this.emit('command', { command: 'tasks', chatId: msg.chat.id.toString(), from: msg.from?.username });
        break;

      case '/standup':
        this.emit('command', { command: 'standup', chatId: msg.chat.id.toString(), from: msg.from?.username });
        break;

      case '/help':
        await this.bot?.sendMessage(msg.chat.id,
          `*Comandos disponibles:*\n\n` +
          `📋 *Gestión*\n` +
          `/status - Estado del sistema\n` +
          `/workers - Ver equipo\n` +
          `/tasks - Lista de tareas\n` +
          `/standup - Reunión rápida\n\n` +
          `🔧 *Operaciones*\n` +
          `crear tarea: [descripción]\n` +
          `asignar [agente] a [tarea]\n` +
          `ping [agente]\n\n` +
          `💬 *Natural*\n` +
          `También puedes escribir naturalmente lo que necesitas.`,
          { parse_mode: 'Markdown' }
        );
        break;

      default:
        if (msg.text?.startsWith('/')) {
          await this.bot?.sendMessage(msg.chat.id, `Comando desconocido. Usa /help para ver los comandos disponibles.`);
        }
    }
  }

  private async handleMessage(msg: TelegramBot.Message): Promise<void> {
    const content = msg.text || msg.caption;
    
    const hasPhoto = msg.photo && msg.photo.length > 0;
    
    if (hasPhoto && !content) {
      await this.bot?.sendMessage(msg.chat.id, '🖼️ Analizando imagen...');
      
      try {
        const photo = msg.photo![msg.photo!.length - 1];
        const file = await this.bot?.getFile(photo.file_id);
        if (file && this.botToken) {
          const fileUrl = `https://api.telegram.org/file/bot${this.botToken}/${file.file_path}`;
          const base64 = await downloadFile(fileUrl);
          
          this.emit('image', {
            platform: 'telegram',
            from: msg.from?.username || msg.from?.first_name || 'Unknown',
            chatId: msg.chat.id.toString(),
            imageBase64: base64,
            caption: content || 'Describe esta imagen en detalle.',
            messageId: msg.message_id,
          });
          return;
        }
      } catch (error) {
        console.error('[Telegram] Error downloading image:', error);
        await this.bot?.sendMessage(msg.chat.id, '❌ Error al procesar la imagen.');
        return;
      }
    }
    
    if (!content && (msg.document || msg.video || msg.sticker || msg.audio || msg.voice)) {
      let mediaType = 'archivo';
      if (msg.video) mediaType = 'video';
      else if (msg.sticker) mediaType = 'sticker';
      else if (msg.audio) mediaType = 'audio';
      else if (msg.voice) mediaType = 'nota de voz';
      else if (msg.document) mediaType = 'documento';
      
      await this.bot?.sendMessage(msg.chat.id, 
        `📎 Recibí tu ${mediaType}.\n\n` +
        `Por ahora solo proceso imágenes (fotos) y texto.\n` +
        `Envia la imagen con una descripción o pregunta.`,
        { parse_mode: 'Markdown' }
      );
      return;
    }
    
    if (!content) return;

    db.insert.messages.values({
      id: randomUUID(),
      platform: 'telegram',
      from_id: msg.from?.id.toString() || 'unknown',
      chat_id: msg.chat.id.toString(),
      content,
      timestamp: new Date().toISOString(),
      processed: 0,
    }).run();

    this.emit('message', {
      platform: 'telegram',
      from: msg.from?.username || msg.from?.first_name || 'Unknown',
      chatId: msg.chat.id.toString(),
      content,
    });
  }

  async sendMessage(chatId: string, text: string, options?: TelegramBot.SendMessageOptions): Promise<number | false> {
    if (!this.isConnected || !this.bot) return false;
    try {
      const result = await this.bot.sendMessage(chatId, text, {
        parse_mode: 'Markdown',
        ...options,
      });
      return result.message_id;
    } catch (error) {
      console.error('[Telegram] Send error:', error);
      return false;
    }
  }

  async replyToMessage(chatId: string, messageId: number, text: string): Promise<number | false> {
    return (await this.sendMessage(chatId, text, { reply_to_message_id: messageId })) as number || false;
  }

  async sendWithKeyboard(chatId: string, text: string, keyboard: TelegramBot.InlineKeyboardMarkup): Promise<number | false> {
    return await this.sendMessage(chatId, text, { reply_markup: keyboard });
  }

  getAdminChatId(): string | undefined {
    return this.adminChatId;
  }

  async notifyAdmin(message: string): Promise<void> {
    if (this.adminChatId) {
      await this.sendMessage(this.adminChatId, message);
    }
  }

  isReady(): boolean {
    return this.isConnected;
  }
}

let telegramInstance: TelegramBridge | null = null;

export function initializeTelegram(token?: string): TelegramBridge {
  if (!telegramInstance) {
    telegramInstance = new TelegramBridge(token);
  }
  return telegramInstance;
}

export function getTelegramBridge(): TelegramBridge | null {
  return telegramInstance;
}
