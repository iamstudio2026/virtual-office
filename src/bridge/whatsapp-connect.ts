import 'dotenv/config';
import { useMultiFileAuthState, DisconnectReason, makeWASocket } from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import { existsSync, mkdirSync } from 'fs';
import qrcodeTerminal from 'qrcode-terminal';

const SESSION_PATH = process.env.WHATSAPP_SESSION_PATH || './sessions/whatsapp';

async function connectToWhatsApp() {
  console.log(`
╔═══════════════════════════════════════════════════════════╗
║                                                           ║
║   📱 WhatsApp Connection                                  ║
║                                                           ║
║   Iniciando...                                           ║
║                                                           ║
╚═══════════════════════════════════════════════════════════╝
  `);

  if (!existsSync(SESSION_PATH)) {
    mkdirSync(SESSION_PATH, { recursive: true });
  }

  const { state, saveCreds } = await useMultiFileAuthState(SESSION_PATH);

  const sock = makeWASocket({
    auth: state,
    printQRInTerminal: false,
    qrTimeout: 120000,
  });

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      console.clear();
      console.log(`
╔═══════════════════════════════════════════════════════════╗
║                                                           ║
║   📱 WhatsApp - ESCANEA EL QR                            ║
║                                                           ║
╚═══════════════════════════════════════════════════════════╝
`);
      qrcodeTerminal.generate(qr, { small: true });
      console.log('\n⏳ Esperando escaneo... (tienes 2 minutos)\n');
    }
    
    if (connection === 'close') {
      const reason = new Boom(lastDisconnect?.error)?.output?.statusCode;
      console.log(`\n❌ Conexión cerrada. Razón: ${reason}\n`);
      
      if (reason === DisconnectReason.loggedOut) {
        console.log('🗑️ Sesión expirada. Borra sessions/whatsapp y ejecuta de nuevo.');
        process.exit();
      } else if (reason !== DisconnectReason.timedOut) {
        console.log('♻️ Reconectando...\n');
        setTimeout(() => connectToWhatsApp(), 3000);
      }
    } else if (connection === 'open') {
      console.clear();
      console.log(`
╔═══════════════════════════════════════════════════════════╗
║                                                           ║
║   ✅ WhatsApp Connected Successfully!                     ║
║                                                           ║
║   Tu WhatsApp ahora está vinculado a Virtual Office       ║
║                                                           ║
╚═══════════════════════════════════════════════════════════╝
      `);
    }
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;

    const from = msg.key.remoteJid;
    const content = msg.message?.conversation || 
                    msg.message?.extendedTextMessage?.text || 
                    msg.message?.imageMessage?.caption;

    if (!content) {
      await sock.sendMessage(from as string, { text: '📷 Recibí tu imagen. Por ahora solo respondo a mensajes de texto.' });
      return;
    }

    console.log(`\n[WhatsApp] Mensaje de ${from}: ${content}\n`);

    await sock.sendMessage(from as string, { text: '⏳ Procesando tu mensaje...' });

    try {
      const response = await fetch('http://localhost:4321/api/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: content, from: 'whatsapp' }),
      });
      
      const data = await response.json();
      await sock.sendMessage(from as string, { text: data.message || '✅ Listo' });
      console.log(`[WhatsApp] Respuesta enviada a ${from}\n`);
    } catch (error) {
      await sock.sendMessage(from as string, { text: '❌ Error procesando el mensaje' });
      console.error('[WhatsApp] Error:', error);
    }
  });

  return sock;
}

connectToWhatsApp().catch(console.error);
