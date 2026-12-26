const { AttachmentBuilder } = require('discord.js');
const axios = require('axios');
const { createHash } = require('crypto');
const PlayerHistory = require('../Models/PlayerHistory');
const path = require('path');
const fs = require('fs');
const statusUpdateLocks = new Map();
const pausedStatusChannels = new Map();
const STATUS_CHANNEL_RETRY_MS = 10 * 60 * 1000;
let createCanvas;
let loadImage;
let registerFont;
try {
    ({ createCanvas, loadImage, registerFont } = require('canvas'));
} catch (error) {
    // Optional native renderer; keep startup quiet and fail safely at call time.
}

// Register fonts
const fontsDir = path.join(__dirname, '../src/fonts');
if (typeof registerFont === 'function' && fs.existsSync(path.join(fontsDir, 'd.ttf'))) {
    registerFont(path.join(fontsDir, 'd.ttf'), { family: 'Minecraft' });
}

const cleanIP = (ip) => ip ? ip.replace(/^https?:\/\//, '').split(':')[0] : '';
const statusChannelKey = (serverId, channelId) => `${serverId}:${channelId || 'missing'}`;

function pauseStatusChannel(key, message) {
    const previous = pausedStatusChannels.get(key);
    if (!previous?.warned) console.warn(message);
    pausedStatusChannels.set(key, {
        retryAt: Date.now() + STATUS_CHANNEL_RETRY_MS,
        warned: true
    });
}

function statusSendNonce(serverId, channelId) {
    return createHash('sha256').update(`${serverId}:${channelId}`).digest('hex').slice(0, 24);
}

module.exports.clearStatusChannelPause = (serverId, channelId) => {
    const prefix = `${serverId}:`;
    for (const key of pausedStatusChannels.keys()) {
        if (key === statusChannelKey(serverId, channelId) || key.startsWith(prefix)) {
            pausedStatusChannels.delete(key);
        }
    }
};

// رابط القالب الخاص بك (ثابت ولا يتغير)
const CARD_TEMPLATE_URL = "https://i.ibb.co/zWdqPyQh/4.png";

async function checkServerStatus(ip, port, type) {
    const cleanIp = cleanIP(ip);
    const url = type === 'java' 
        ? `https://api.mcsrvstat.us/3/${cleanIp}:${port}`
        : `https://api.mcsrvstat.us/bedrock/3/${cleanIp}:${port}`;
    
    try {
        const response = await axios.get(url, { timeout: 10000 });
        return { success: true, data: response.data };
    } catch (error) {
        return { success: false, data: { online: false } };
    }
}

// دالة رسم المربعات المدورة (خاصة برؤوس اللاعبين فقط)
function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}

async function loadPlayerHeads(playerNames) {
    const heads = [];
    for (const name of playerNames) {
        try {
            const url = `https://mc-heads.net/avatar/${name}/64`;
            const img = await loadImage(url);
            heads.push({ name, img });
        } catch {
            heads.push({ name, img: null });
        }
    }
    return heads;
}

// ==========================================
// دالة توليد الصورة (بإحداثيات دقيقة للقالب)
// ==========================================
async function generateStatusImage(server, statusData, translate = (key) => key) {
    if (typeof createCanvas !== 'function' || typeof loadImage !== 'function') return null;
    try {
        // المقاسات ثابتة كما طلبت (1400x580)
        const width = 1774;
        const height = 887;
        const canvas = createCanvas(width, height);
        const ctx = canvas.getContext('2d');

        const isOnline = statusData?.online;
        const players = statusData?.players || { online: 0, max: 0 };
        const version = statusData?.version || 'N/A';
        const versionLabel = (typeof version === 'string' ? version : (version.name || '')).match(/\d+\.\d+\s*-\s*\d+\.\d+/)?.[0] || 'غير متوفر';
        const cleanIpAddr = cleanIP(server.javaIP || server.bedrockIP);
        const port = server.javaPort || server.bedrockPort || 25565;
        const iconUrl = `https://api.mcstatus.io/v2/icon/${cleanIpAddr}:${port}`;

        // =======================
        // 1. رسم قالب الخلفية فقط
        // =======================
        const templateBg = await loadImage(CARD_TEMPLATE_URL);
        ctx.drawImage(templateBg, 0, 0, width, height);

        // =======================
        // 2. وضع العناصر الجديدة فوق القالب
        // =======================

        // --- شعار السيرفر (المكعب) ---
        try {
            const icon = await loadImage(iconUrl);
            const iconSize = 330;
            // مركز المربع الأيسر (X: 140, Y: 140)
            ctx.drawImage(icon, 155, 205, iconSize, iconSize);
        } catch { /* تجاهل الشعار إذا تعذر تحميله */ }

        // --- النقطة الخضراء/الحمراء والنص ---
        const statusColor = isOnline ? '#00B67A' : '#E74C3C';
        const statusText = translate(isOnline ? 'ONLINE' : 'OFFLINE');

        ctx.beginPath();
        ctx.arc(610, 270, 12, 0, Math.PI * 2); // مكان النقطة
        ctx.fillStyle = statusColor;
        ctx.fill();

        ctx.font = 'bold 35px Poppins';
        ctx.fillStyle = statusColor;
        ctx.textAlign = 'left';
        ctx.fillText(statusText, 660, 285); // مكان النص

        // --- عدد اللاعبين ---
        
        ctx.font = 'bold 50px Poppins';
        ctx.fillStyle = '#202a3e';
        const countText = `${players.online}`;
        ctx.fillText(countText, 655, 455);
        const numW = ctx.measureText(countText).width;
        
        ctx.font = '38px Poppins';
        ctx.fillStyle = '#AAAAAA';
        ctx.fillText(` / ${players.max}`, 655+ numW + 5, 452);

        // --- الإصدار ---
        
        ctx.font = '34px Poppins';
        ctx.fillStyle = '#202a3e';
        ctx.fillText(versionLabel, 1245, 320);

        // --- الآي بي (IP) ---
        
        ctx.font = '38px Poppins';
        ctx.fillStyle = '#202a3e';
        ctx.fillText(cleanIpAddr || 'play.server.net', 1245, 495);

        // --- البينج (Ping) ---
        const pingValue = Number.isFinite(Number(statusData?.latency)) ? Number(statusData.latency) : null;
        ctx.font = 'bold 38px Poppins';
        ctx.fillStyle = '#202a3e';
        ctx.fillText(pingValue === null ? '—' : `${pingValue}`, 360, 657);
       // const pingNumW = ctx.measureText(`${pingValue}`).width;
        
        // --- رؤوس اللاعبين (الإطارات الخشبية) ---
        const realPlayerNames = Array.isArray(statusData?.players?.list)
            ? statusData.players.list.map(player => typeof player === 'string' ? player : player?.name).filter(Boolean).slice(0, 5)
            : [];
        const playerHeads = await loadPlayerHeads(realPlayerNames);

        const headSize = 78;
        const frameSize = 78;
        const framePad = (frameSize - headSize) / 2;
        const headSpacing = 105;
        const headsStartX = 625; // بداية الرؤوس في القالب
        const headsY = 608;

        for (let i = 0; i < playerHeads.length; i++) {
            const head = playerHeads[i];
            const fx = headsStartX + i * (frameSize + headSpacing);
            const fy = headsY;

            // رسم إطار خشبي
            ctx.fillStyle = '#5C3310';
            rr(ctx, fx, fy, frameSize, frameSize, 5);
            ctx.fill();
            ctx.fillStyle = '#8B5A2B';
            rr(ctx, fx + 3, fy + 3, frameSize - 6, frameSize - 6, 4);
            ctx.fill();
            ctx.fillStyle = '#2B1A0A';
            rr(ctx, fx + 6, fy + 6, frameSize - 12, frameSize - 12, 3);
            ctx.fill();

            // رسم الرأس
            if (head.img) {
                ctx.drawImage(head.img, fx + framePad, fy + framePad, headSize, headSize);
            } else {
                // في حال تعذر تحميل الرأس
                ctx.fillStyle = '#666666';
                rr(ctx, fx + 12, fy + 12, headSize - 6, headSize - 6, 2);
                ctx.fill();
                ctx.font = '18px Arial';
                ctx.fillStyle = '#FFFFFF';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('?', fx + frameSize / 2, fy + frameSize / 2);
            }
        }

        return canvas.toBuffer();

    } catch (error) {
        console.error('Image generation failed:', error.message);
        if (typeof createCanvas !== 'function') return null;
        // صورة خطأ بسيطة
        const errCanvas = createCanvas(800, 400);
        const errCtx = errCanvas.getContext('2d');
        errCtx.fillStyle = '#FF0000';
        errCtx.fillRect(0, 0, 800, 400);
        errCtx.fillStyle = '#FFFFFF';
        errCtx.font = 'bold 40px Arial';
        errCtx.textAlign = 'center';
        errCtx.fillText(translate('IMAGE_GENERATION_FAILED'), 400, 200);
        return errCanvas.toBuffer();
    }
}

// ==========================================
// الدالة الرئيسية لتحديث السيرفر
// ==========================================
module.exports.updateServerStatus = async (client, server, settings) => {
    const lockKey = String(server?.serverId || settings?.serverId || '');
    const channelKey = statusChannelKey(lockKey, settings?.statusChannelId);
    if ((pausedStatusChannels.get(channelKey)?.retryAt || 0) > Date.now()) {
        return { success: false, reason: 'channel_paused' };
    }
    if (lockKey && statusUpdateLocks.get(lockKey)) return statusUpdateLocks.get(lockKey);
    const run = (async () => {
    try {
        if (!settings?.statusChannelId) {
            pauseStatusChannel(channelKey, `Status image update paused for ${server.serverName || lockKey}: no status channel is configured.`);
            return { success: false, reason: 'channel_unavailable' };
        }
        let channel;
        try {
            channel = await client.channels.fetch(settings.statusChannelId);
        } catch (error) {
            pauseStatusChannel(channelKey, `Status image update paused for ${server.serverName || lockKey}: configured status channel could not be fetched (${error?.message || 'unknown error'}).`);
            return { success: false, reason: 'channel_unavailable' };
        }
        if (!channel || typeof channel.send !== 'function') {
            pauseStatusChannel(channelKey, `Status image update paused for ${server.serverName || lockKey}: configured status channel is not sendable.`);
            return { success: false, reason: 'channel_unavailable' };
        }
        pausedStatusChannels.delete(channelKey);

        const status = await checkServerStatus(
            server.serverType === 'java' ? server.javaIP : server.bedrockIP,
            server.serverType === 'java' ? server.javaPort : server.bedrockPort,
            server.serverType
        );

        // تسجيل الإحصائيات في قاعدة البيانات لآخر 48 ساعة
        if (status.success && status.data && typeof status.data.players?.online === 'number') {
            try {
                await PlayerHistory.create({
                    serverId: server.serverId,
                    onlinePlayers: status.data.players.online,
                    timestamp: new Date()
                });
            } catch (err) {
                console.error(`Failed to save player history for ${server.serverId}:`, err.message);
            }
        }

        const guildId = server.serverId || settings.guildId;
        const translate = (key, variables = {}) => typeof client.t === 'function'
            ? client.t(guildId, key, variables)
            : key;
        const imageBuffer = await generateStatusImage(server, status.data, translate);
        if (!imageBuffer) {
            console.warn('Status image update skipped: renderer unavailable.');
            return { success: false, reason: 'renderer_unavailable' };
        }
        const attachment = new AttachmentBuilder(imageBuffer, { name: 'status.png' });

        if (settings.statusMessageId) {
            if (!channel.messages || typeof channel.messages.fetch !== 'function') {
                pauseStatusChannel(channelKey, `Status card update paused for ${server.serverName || lockKey}: the existing message cannot be fetched safely; refusing to send a duplicate.`);
                return { success: false, reason: 'existing_message_unavailable' };
            }
            try {
                const message = await channel.messages.fetch(settings.statusMessageId);
                await message.edit({ files: [attachment], content: '' });
            } catch (error) {
                const code = Number(error?.code);
                const isUnknownMessage = code === 10008 || String(error?.message || '').toLowerCase().includes('unknown message');
                if (!isUnknownMessage) {
                    pauseStatusChannel(channelKey, `Status card update paused for ${server.serverName || lockKey}: existing Discord message could not be edited (${error?.message || 'unknown error'}).`);
                    return { success: false, reason: 'message_edit_failed' };
                }
                const newMessage = await channel.send({
                    files: [attachment],
                    nonce: statusSendNonce(lockKey, settings.statusChannelId),
                    enforceNonce: true
                });
                settings.statusMessageId = newMessage.id;
                await settings.save();
            }
        } else {
            const newMessage = await channel.send({
                files: [attachment],
                nonce: statusSendNonce(lockKey, settings.statusChannelId),
                enforceNonce: true
            });
            settings.statusMessageId = newMessage.id;
            await settings.save();
        }

        settings.lastUpdated = Date.now();
        await settings.save();
        return { success: true };
    } catch (error) {
        const code = Number(error?.code);
        if ([10003, 50001, 50013].includes(code)) {
            pauseStatusChannel(channelKey, `Status image update paused for ${server.serverName || lockKey}: Discord rejected access to the configured status channel (${error.message}).`);
        } else {
            console.error(`Status Update Error [${server.serverName}]:`, error.message);
        }
        return { success: false, reason: 'update_failed' };
    }
    })();
    if (lockKey) {
        statusUpdateLocks.set(lockKey, run);
        run.finally(() => {
            if (statusUpdateLocks.get(lockKey) === run) statusUpdateLocks.delete(lockKey);
        });
    }
    return run;
};
