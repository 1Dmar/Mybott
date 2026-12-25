'use strict';

const DOWNLOAD_COUNTER_ID = 'promcbot-1.6.0';

function isCompletedGetDownload(request, response) {
  return request?.method === 'GET' && response?.statusCode === 200;
}

async function recordCompletedDownload(counterModel, downloadedAt = new Date()) {
  try {
    return await counterModel.findOneAndUpdate(
      { _id: DOWNLOAD_COUNTER_ID },
      { $inc: { downloads: 1 }, $set: { lastDownloadedAt: downloadedAt } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).lean();
  } catch (error) {
    if (error?.code !== 11000) throw error;
    return counterModel.findOneAndUpdate(
      { _id: DOWNLOAD_COUNTER_ID },
      { $inc: { downloads: 1 }, $set: { lastDownloadedAt: downloadedAt } },
      { new: true },
    ).lean();
  }
}

module.exports = { DOWNLOAD_COUNTER_ID, isCompletedGetDownload, recordCompletedDownload };
