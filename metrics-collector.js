/**
 * Nexo Cloud - Metrics Collector Script (v1.0.0)
 * 
 * This script simulates a metrics collector running on a server/container.
 * It periodically collects system metrics and sends them to the Nexo API.
 */

const API_ENDPOINT = process.env.NEXO_API_URL || 'http://localhost:3000/api/metrics';
const API_KEY = process.env.NEXO_API_KEY;

async function collectMetrics() {
  if (!API_KEY) {
    console.error('NEXO_API_KEY is required.');
    return;
  }

  // In a real scenario, we would use 'os-utils' or 'systeminformation'
  const payload = {
    cpu: Math.random() * 100,
    memory: Math.random() * 100,
    network: Math.random() * 1000,
    timestamp: new Date().toISOString(),
  };

  try {
    const response = await fetch(API_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${API_KEY}`,
      },
      body: JSON.stringify(payload),
    });

    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || `Request failed with status ${response.status}`);
    }
    console.log(`[${new Date().toISOString()}] Metrics pushed:`, result);
  } catch (error) {
    console.error(`[${new Date().toISOString()}] Failed to push metrics:`, error.message);
  }
}

if (API_KEY) {
  console.log(`Nexo Collector started: ${API_ENDPOINT}`);
  setInterval(collectMetrics, 10000);
  collectMetrics();
}
