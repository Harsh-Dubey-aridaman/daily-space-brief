import 'dotenv/config';
import fetch from 'node-fetch';
import Anthropic from '@anthropic-ai/sdk';

const NASA_KEY = process.env.NASA_API_KEY;
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY;

if (!NASA_KEY || NASA_KEY === 'your_nasa_key_here') {
  console.error('Error: Set NASA_API_KEY in your .env file');
  process.exit(1);
}
if (!ANTHROPIC_KEY || ANTHROPIC_KEY === 'your_anthropic_key_here') {
  console.error('Error: Set ANTHROPIC_API_KEY in your .env file');
  process.exit(1);
}

const today = new Date().toISOString().slice(0, 10);

async function fetchAPOD() {
  const res = await fetch(
    `https://api.nasa.gov/planetary/apod?api_key=${NASA_KEY}`
  );
  if (!res.ok) throw new Error(`APOD API error: ${res.status} ${res.statusText}`);
  return res.json();
}

async function fetchNEO() {
  const res = await fetch(
    `https://api.nasa.gov/neo/rest/v1/feed?start_date=${today}&end_date=${today}&api_key=${NASA_KEY}`
  );
  if (!res.ok) throw new Error(`NEO API error: ${res.status} ${res.statusText}`);
  return res.json();
}

function summarizeNEO(neoData) {
  const objects = neoData.near_earth_objects[today] ?? [];
  const count = objects.length;
  const hazardous = objects.filter((o) => o.is_potentially_hazardous_asteroid);
  const closest = objects.reduce((min, o) => {
    const dist = parseFloat(o.close_approach_data[0]?.miss_distance?.kilometers ?? Infinity);
    return dist < min.dist ? { name: o.name, dist } : min;
  }, { name: null, dist: Infinity });

  return {
    count,
    hazardousCount: hazardous.length,
    closestName: closest.name,
    closestDistKm: closest.dist === Infinity ? null : Math.round(closest.dist).toLocaleString(),
  };
}

async function generateBriefing(apod, neoSummary) {
  const client = new Anthropic({ apiKey: ANTHROPIC_KEY });

  const userPrompt = `
Today's Astronomy Picture of the Day:
- Title: ${apod.title}
- Date: ${apod.date}
- Explanation: ${apod.explanation}

Today's Near-Earth Objects (${today}):
- Total objects passing near Earth: ${neoSummary.count}
- Potentially hazardous: ${neoSummary.hazardousCount}
- Closest approach: ${neoSummary.closestName ?? 'N/A'} at ${neoSummary.closestDistKm ?? 'N/A'} km

Write a space briefing narration in the style of Carl Sagan — poetic, awe-inspiring, and humbling.
Maximum 150 words. No headings or lists, just flowing prose.
`.trim();

  const message = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 300,
    messages: [{ role: 'user', content: userPrompt }],
  });

  return message.content[0].text;
}

function printBriefing(narration, apod) {
  const divider = '═'.repeat(60);
  console.log(`\n${divider}`);
  console.log(`  🌌  DAILY SPACE BRIEF  —  ${today}`);
  console.log(divider);
  console.log(`\n  APOD: ${apod.title}\n`);
  console.log(
    narration
      .split('\n')
      .map((line) => `  ${line}`)
      .join('\n')
  );
  console.log(`\n${divider}\n`);
}

async function main() {
  console.log('Fetching today\'s space data...');

  const [apod, neoData] = await Promise.all([fetchAPOD(), fetchNEO()]);
  const neoSummary = summarizeNEO(neoData);

  console.log('Generating Carl Sagan narration...\n');
  const narration = await generateBriefing(apod, neoSummary);

  printBriefing(narration, apod);
}

main().catch((err) => {
  console.error(`\nFailed: ${err.message}`);
  process.exit(1);
});
