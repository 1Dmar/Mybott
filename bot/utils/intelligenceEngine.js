const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function numeric(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function inWindow(date, start, end) {
  const time = new Date(date).getTime();
  return Number.isFinite(time) && time >= start && time < end;
}

function average(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function percentChange(current, previous) {
  if (current === null || previous === null || previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

function countChange(current, previous) {
  if (!previous) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

function summarizeTelemetry(events, now = Date.now()) {
  const recentStart = now - WINDOW_MS;
  const previousStart = now - WINDOW_MS * 2;
  const recent = events.filter(event => inWindow(event.occurredAt, recentStart, now));
  const previous = events.filter(event => inWindow(event.occurredAt, previousStart, recentStart));
  const recentCounts = recent.filter(event => event.type === 'player_count').map(event => numeric(event.data?.onlinePlayers)).filter(value => value !== null);
  const previousCounts = previous.filter(event => event.type === 'player_count').map(event => numeric(event.data?.onlinePlayers)).filter(value => value !== null);
  const recentSession = recent.filter(event => event.type === 'player_leave').map(event => numeric(event.data?.sessionSeconds)).filter(value => value !== null && value >= 0);
  const previousSession = previous.filter(event => event.type === 'player_leave').map(event => numeric(event.data?.sessionSeconds)).filter(value => value !== null && value >= 0);
  const recentAverage = average(recentCounts);
  const previousAverage = average(previousCounts);
  const recentSessionAverage = average(recentSession);
  const previousSessionAverage = average(previousSession);
  const activityChange = percentChange(recentAverage, previousAverage);
  const sessionChange = percentChange(recentSessionAverage, previousSessionAverage);
  const recentJoins = recent.filter(event => event.type === 'player_join');
  const previousJoins = previous.filter(event => event.type === 'player_join');
  const recentLeaves = recent.filter(event => event.type === 'player_leave');
  const previousLeaves = previous.filter(event => event.type === 'player_leave');
  const recentUnique = new Set(recentJoins.map(event => String(event.data?.uuid || '')).filter(Boolean));
  const previousUnique = new Set(previousJoins.map(event => String(event.data?.uuid || '')).filter(Boolean));
  const returningPlayers = [...recentUnique].filter(uuid => previousUnique.has(uuid)).length;
  const confidence = recent.length >= 10 && previous.length >= 10 ? 'high' : recent.length >= 3 && previous.length >= 3 ? 'medium' : 'insufficient';

  const result = {
    generatedAt: new Date(now).toISOString(),
    windows: { recentStart: new Date(recentStart).toISOString(), previousStart: new Date(previousStart).toISOString(), end: new Date(now).toISOString() },
    confidence,
    sample: { recentEvents: recent.length, previousEvents: previous.length, recentPlayerCountPoints: recentCounts.length, previousPlayerCountPoints: previousCounts.length, recentSessions: recentSession.length, previousSessions: previousSession.length, recentJoins: recentJoins.length, previousJoins: previousJoins.length, recentLeaves: recentLeaves.length, previousLeaves: previousLeaves.length },
    observations: [],
    analysis: [],
    recommendations: [],
  };

  if (recentAverage !== null) result.observations.push({ key: 'average_online_players', value: Number(recentAverage.toFixed(2)), evidence: `Based on ${recentCounts.length} player_count observations in the recent window.` });
  if (previousAverage !== null) result.observations.push({ key: 'previous_average_online_players', value: Number(previousAverage.toFixed(2)), evidence: `Based on ${previousCounts.length} player_count observations in the comparison window.` });
  if (returningPlayers > 0) result.observations.push({ key: 'returning_players', value: returningPlayers, evidence: 'UUIDs observed in both comparison windows.' });
  if (recentSessionAverage !== null) result.observations.push({ key: 'average_session_seconds', value: Number(recentSessionAverage.toFixed(2)), evidence: `Based on ${recentSession.length} player_leave events.` });
  if (recentJoins.length || previousJoins.length) result.observations.push({ key: 'join_volume', recent: recentJoins.length, previous: previousJoins.length, evidence: 'Count of measured player_join events in each equal window.' });

  if (activityChange !== null && confidence !== 'insufficient') {
    result.analysis.push({ key: 'activity_trend', changePercent: Number(activityChange.toFixed(2)), interpretation: activityChange < -5 ? 'Activity declined in the recent window.' : activityChange > 5 ? 'Activity increased in the recent window.' : 'Activity was broadly stable in the recent window.', evidence: 'Comparison of average online-player observations across two equal windows.' });
    if (activityChange < -5) result.recommendations.push({ what: 'Investigate the measured activity decline', severity: 'medium', evidence: `Average online players changed from ${previousAverage.toFixed(2)} to ${recentAverage.toFixed(2)} (${activityChange.toFixed(2)}%) across two equal 7-day windows.`, why: 'The decline is measured in plugin player-count observations; it does not prove a single cause such as member loss.', whyItMatters: 'A sustained lower active-player baseline can reduce repeat visits and makes server issues harder to detect through normal activity.', action: 'Compare the decline window with server uptime, join/leave events, and recent gameplay or onboarding changes. Improve the specific friction found there, then keep the plugin online for another measured comparison window.' });
  }
  if (sessionChange !== null && confidence !== 'insufficient') {
    result.analysis.push({ key: 'session_duration_trend', changePercent: Number(sessionChange.toFixed(2)), interpretation: sessionChange < -5 ? 'Average observed session duration declined.' : sessionChange > 5 ? 'Average observed session duration increased.' : 'Average observed session duration was broadly stable.', evidence: 'Comparison of durations from recorded player_leave events.' });
    if (sessionChange < -5) result.recommendations.push({ what: 'Investigate shorter player sessions', severity: 'medium', evidence: `Average measured session duration changed from ${previousSessionAverage.toFixed(0)}s to ${recentSessionAverage.toFixed(0)}s (${sessionChange.toFixed(2)}%).`, why: 'Players are leaving sooner in the recent comparison window.', whyItMatters: 'Shorter sessions can indicate onboarding friction, missing content, instability, or a poor return loop, but telemetry alone cannot select one cause.', action: 'Review server logs and join/leave times for the decline window, then test the first-player journey and one core gameplay loop. Keep collecting telemetry to validate whether session duration recovers.' });
  }
  const joinChange = countChange(recentJoins.length, previousJoins.length);
  if (joinChange !== null && confidence !== 'insufficient' && joinChange < -20) {
    result.analysis.push({ key: 'join_volume_trend', changePercent: Number(joinChange.toFixed(2)), interpretation: 'Measured player joins declined in the recent window.', evidence: 'Comparison of player_join event counts across two equal windows.' });
    result.recommendations.push({ what: 'Improve the measured player acquisition funnel', severity: 'medium', evidence: `Measured joins changed from ${previousJoins.length} to ${recentJoins.length} (${joinChange.toFixed(2)}%) across two equal 7-day windows.`, why: 'Fewer joins means fewer opportunities for active-player growth in the measured server telemetry.', whyItMatters: 'This is a server-activity signal, not proof that Discord membership declined; historical member counts are not available from plugin telemetry.', action: 'Check the server listing, invite/onboarding path, first-player experience, and recent uptime during the decline window. Change one measurable factor at a time and compare the next 7-day window.' });
  }
  if (recentUnique.size > 0) {
    result.analysis.push({ key: 'returning_player_signal', returningPlayers, recentJoinedPlayers: recentUnique.size, interpretation: 'Returning-player count is an observed overlap, not a prediction.' });
  }
  if (confidence === 'insufficient') {
    result.analysis.push({ key: 'insufficient_data', interpretation: 'There are not enough telemetry events in both comparison windows for a reliable trend.' });
  }
  return result;
}

module.exports = { WINDOW_MS, summarizeTelemetry };
