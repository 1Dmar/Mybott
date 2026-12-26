const cron = require('node-cron');
const { updateServerStatus } = require('./statusUpdater');

const cronJobs = new Map();

module.exports.scheduleCronJobs = async (client) => {
  cronJobs.forEach(job => job.stop());
  cronJobs.clear();

  if (!client.db || !client.db.StatusBar || !client.db.Server) {
    console.error('Database models not initialized. Cron jobs not scheduled.');
    return 0;
  }

  const dbManager = require('./dbManager');
  if (!dbManager.isConnected()) {
    console.log('ℹ️ DB not connected — skipping scheduling cron jobs.');
    return 0;
  }

  try {
    const allSettings = await client.db.StatusBar.find();
    
    for (const settings of allSettings) {
      if (!settings.statusChannelId) continue;
      const interval = settings.updateInterval || 1;
      const job = cron.schedule(`*/${interval} * * * *`, async () => {
        try {
          const [server, latestSettings] = await Promise.all([
            client.db.Server.findOne({ serverId: settings.serverId }),
            client.db.StatusBar.findOne({ serverId: settings.serverId })
          ]);
          if (server && latestSettings) {
            await updateServerStatus(client, server, latestSettings);
          }
        } catch (error) {
          console.error(`Cron Job Error [${settings.serverId}]:`, error.message);
        }
      });

      cronJobs.set(settings.serverId, job);
    }
    
    return cronJobs.size;
  } catch (error) {
    console.error('Failed to fetch status settings:', error.message);
    return 0;
  }
};
