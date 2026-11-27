import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const JSON_API_BASE = 'https://json.tarkov.dev';

function isTaskRecord(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  return (
    'objectives' in obj ||
    'trader' in obj ||
    'minPlayerLevel' in obj ||
    'wikiLink' in obj ||
    'kappaRequired' in obj ||
    'taskRequirements' in obj
  );
}

function isNamedEntityRecord(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  return ('name' in obj || 'normalizedName' in obj) && !Array.isArray(obj.name);
}

function toCollectionResult(container) {
  if (Array.isArray(container)) {
    const list = container.filter(v => v && typeof v === 'object');
    const byId = {};
    for (const item of list) {
      if (item.id) byId[item.id] = item;
    }
    return { list, byId };
  }
  if (container && typeof container === 'object') {
    const list = [];
    const byId = {};
    for (const [k, v] of Object.entries(container)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const rec = { id: v.id || k, ...v };
        list.push(rec);
        byId[rec.id] = rec;
        if (k !== rec.id) byId[k] = rec;
      }
    }
    return { list, byId };
  }
  return { list: [], byId: {} };
}

function unwrapCollection(payload, preferredKeys, recordCheckFn) {
  if (!payload || typeof payload !== 'object') return { list: [], byId: {} };
  const root = ('data' in payload && payload.data && typeof payload.data === 'object') ? payload.data : payload;

  if (Array.isArray(root)) return toCollectionResult(root);

  if (Array.isArray(preferredKeys)) {
    for (const key of preferredKeys) {
      if (root[key] && typeof root[key] === 'object') {
        const res = toCollectionResult(root[key]);
        if (res.list.length > 0) return res;
      }
    }
  }

  const directVals = Object.values(root).filter(v => v && typeof v === 'object' && !Array.isArray(v));
  const directMatches = recordCheckFn ? directVals.filter(recordCheckFn).length : directVals.length;
  if (directMatches > 0 && directMatches >= Math.min(directVals.length, 3) && directVals.length > 5) {
    return toCollectionResult(root);
  }

  let best = { list: [], byId: {}, score: -1 };
  const inspect = (obj, depth) => {
    if (!obj || typeof obj !== 'object' || depth > 2) return;
    for (const val of Object.values(obj)) {
      if (!val || typeof val !== 'object') continue;
      const cand = toCollectionResult(val);
      if (cand.list.length > 0) {
        const matches = recordCheckFn ? cand.list.filter(recordCheckFn).length : cand.list.length;
        const score = matches > 0 ? matches * 1000 + cand.list.length : cand.list.length;
        if (score > best.score) best = { ...cand, score };
      }
      if (!Array.isArray(val) && depth < 2 && Object.keys(val).length <= 15) {
        inspect(val, depth + 1);
      }
    }
  };
  inspect(root, 0);

  return best.list.length > 0 ? { list: best.list, byId: best.byId } : toCollectionResult(root);
}

function unwrapDict(payload) {
  if (!payload || typeof payload !== 'object') return {};
  const root = ('data' in payload && payload.data && typeof payload.data === 'object') ? payload.data : payload;
  let strCount = 0;
  for (const v of Object.values(root)) {
    if (typeof v === 'string') strCount++;
  }
  if (strCount > 5) return root;
  let bestDict = root;
  let bestCount = strCount;
  for (const v of Object.values(root)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      let c = 0;
      for (const sv of Object.values(v)) {
        if (typeof sv === 'string') c++;
      }
      if (c > bestCount) {
        bestCount = c;
        bestDict = v;
      }
    }
  }
  return bestDict;
}

function prettifySlug(slug) {
  if (!slug || typeof slug !== 'string') return '';
  return slug.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function resolveText(raw, primaryDict, fallbackDict, normalizedFallback) {
  if (typeof raw === 'string' && raw.length > 0) {
    if (primaryDict && typeof primaryDict[raw] === 'string' && primaryDict[raw]) return primaryDict[raw];
    if (fallbackDict && typeof fallbackDict[raw] === 'string' && fallbackDict[raw]) return fallbackDict[raw];
    if (!/^[0-9a-f]{24}(\s+\w+)?$/i.test(raw)) return raw;
  }
  if (normalizedFallback) return prettifySlug(normalizedFallback);
  return typeof raw === 'string' ? raw : '';
}

async function fetchJsonOptional(url) {
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function fetchAndSaveTasks({ gameMode = 'regular', lang = 'ja' } = {}) {
  const tasksUrl = `${JSON_API_BASE}/${gameMode}/tasks`;
  const tasksRes = await fetch(tasksUrl, { headers: { Accept: 'application/json' } });
  if (!tasksRes.ok) {
    throw new Error(`Failed to fetch ${tasksUrl}: HTTP ${tasksRes.status}`);
  }
  const tasksPayload = await tasksRes.json();

  const [
    tradersPayload,
    mapsPayload,
    tasksDictLang,
    tasksDictEn,
    tradersDictLang,
    tradersDictEn,
    mapsDictLang,
    mapsDictEn
  ] = await Promise.all([
    fetchJsonOptional(`${JSON_API_BASE}/${gameMode}/traders`),
    fetchJsonOptional(`${JSON_API_BASE}/${gameMode}/maps`),
    fetchJsonOptional(`${JSON_API_BASE}/regular/tasks_${lang}`),
    lang === 'en' ? Promise.resolve(null) : fetchJsonOptional(`${JSON_API_BASE}/regular/tasks_en`),
    fetchJsonOptional(`${JSON_API_BASE}/regular/traders_${lang}`),
    lang === 'en' ? Promise.resolve(null) : fetchJsonOptional(`${JSON_API_BASE}/regular/traders_en`),
    fetchJsonOptional(`${JSON_API_BASE}/regular/maps_${lang}`),
    lang === 'en' ? Promise.resolve(null) : fetchJsonOptional(`${JSON_API_BASE}/regular/maps_en`)
  ]);

  const { list: rawTasks, byId: rawTasksById } = unwrapCollection(
    tasksPayload,
    ['Task', 'tasks', 'Tasks', 'quests'],
    isTaskRecord
  );
  const { byId: tradersById } = unwrapCollection(
    tradersPayload,
    ['Trader', 'traders', 'Traders'],
    isNamedEntityRecord
  );
  const { byId: mapsById } = unwrapCollection(
    mapsPayload,
    ['Map', 'maps', 'Maps'],
    isNamedEntityRecord
  );

  const tDict = unwrapDict(tasksDictLang);
  const tDictEn = unwrapDict(tasksDictEn);
  const trDict = unwrapDict(tradersDictLang);
  const trDictEn = unwrapDict(tradersDictEn);
  const mDict = unwrapDict(mapsDictLang);
  const mDictEn = unwrapDict(mapsDictEn);

  const resolveTrader = (traderRef) => {
    if (!traderRef) return { id: 'unknown', name: 'Unknown', normalizedName: 'unknown' };
    if (typeof traderRef === 'object' && traderRef.name) {
      return {
        id: traderRef.id || traderRef.name,
        name: resolveText(traderRef.name, trDict, trDictEn, traderRef.normalizedName),
        normalizedName: traderRef.normalizedName || traderRef.id || traderRef.name
      };
    }
    const id = typeof traderRef === 'string' ? traderRef : traderRef.id;
    const trObj = tradersById[id];
    if (!trObj) return { id, name: prettifySlug(id) || 'Unknown', normalizedName: id };
    return {
      id: trObj.id || id,
      name: resolveText(trObj.name, trDict, trDictEn, trObj.normalizedName),
      enName: resolveText(trObj.name, trDictEn, trDict, trObj.normalizedName) || prettifySlug(trObj.normalizedName || id),
      normalizedName: trObj.normalizedName || id
    };
  };

  const resolveMap = (mapRef) => {
    if (!mapRef) return null;
    if (typeof mapRef === 'object' && mapRef.name) {
      return {
        id: mapRef.id || mapRef.name,
        name: resolveText(mapRef.name, mDict, mDictEn, mapRef.normalizedName),
        normalizedName: mapRef.normalizedName || mapRef.id || mapRef.name
      };
    }
    const id = typeof mapRef === 'string' ? mapRef : mapRef.id;
    const mObj = mapsById[id];
    if (!mObj) return { id, name: prettifySlug(id), normalizedName: id };
    return {
      id: mObj.id || id,
      name: resolveText(mObj.name, mDict, mDictEn, mObj.normalizedName),
      normalizedName: mObj.normalizedName || id
    };
  };

  const validRawTasks = rawTasks.filter(raw => raw && typeof raw === 'object' && (isTaskRecord(raw) || raw.name));

  const tasks = validRawTasks.map(raw => {
    const name = resolveText(raw.name, tDict, tDictEn, raw.normalizedName) || raw.id;
    const enName = resolveText(raw.name, tDictEn, tDict, raw.normalizedName) || name;
    const wikiLink = (raw.wikiLink && typeof raw.wikiLink === 'string' && raw.wikiLink.startsWith('http'))
      ? raw.wikiLink
      : `https://escapefromtarkov.fandom.com/wiki/${encodeURIComponent(enName.replace(/\s+/g, '_'))}`;

    const objectives = Array.isArray(raw.objectives)
      ? raw.objectives.map((o, idx) => ({
          id: o.id || `${raw.id}-obj-${idx}`,
          type: o.type || '',
          description: resolveText(o.description, tDict, tDictEn, '') || '目標詳細なし',
          optional: Boolean(o.optional),
          maps: Array.isArray(o.maps) ? o.maps.map(resolveMap).filter(Boolean) : [],
          zones: Array.isArray(o.zones)
            ? o.zones.map(z => ({
                id: z.id,
                map: resolveMap(z.map),
                position: z.position || null,
                outline: Array.isArray(z.outline) ? z.outline : []
              }))
            : [],
          possibleLocations: Array.isArray(o.possibleLocations)
            ? o.possibleLocations.map(loc => ({
                map: resolveMap(loc.map),
                positions: Array.isArray(loc.positions) ? loc.positions : []
              }))
            : []
        }))
      : [];

    const taskRequirements = Array.isArray(raw.taskRequirements)
      ? raw.taskRequirements.map(req => {
          const reqTaskId = typeof req.task === 'string' ? req.task : req.task?.id;
          const targetRaw = reqTaskId ? rawTasksById[reqTaskId] : null;
          const reqName = targetRaw
            ? resolveText(targetRaw.name, tDict, tDictEn, targetRaw.normalizedName)
            : (typeof req.task === 'object' && req.task?.name ? resolveText(req.task.name, tDict, tDictEn, '') : reqTaskId);
          return reqTaskId ? { task: { id: reqTaskId, name: reqName || reqTaskId }, status: req.status || [] } : null;
        }).filter(Boolean)
      : [];

    const traderObj = resolveTrader(raw.trader);
    const jpWikiLink = (traderObj.enName && enName) ? `https://wikiwiki.jp/eft/${encodeURIComponent(traderObj.enName)}/${encodeURIComponent(enName)}` : 'https://wikiwiki.jp/eft/%3A%E3%82%BF%E3%82%B9%E3%82%AF%E4%B8%80%E8%A6%A7';
    return {
      id: raw.id,
      name,
      enName,
      wikiLink,
      jpWikiLink,
      minPlayerLevel: raw.minPlayerLevel ?? 1,
      experience: raw.experience ?? 0,
      kappaRequired: Boolean(raw.kappaRequired),
      lightkeeperRequired: Boolean(raw.lightkeeperRequired),
      trader: traderObj,
      map: resolveMap(raw.map),
      taskRequirements,
      objectives
    };
  });

  await fs.mkdir(DATA_DIR, { recursive: true });
  const outFile = path.join(DATA_DIR, `tasks-${gameMode}-${lang}.json`);
  const output = {
    source: 'json.tarkov.dev',
    gameMode,
    lang,
    updatedAt: new Date().toISOString(),
    count: tasks.length,
    tasks
  };
  await fs.writeFile(outFile, JSON.stringify(output, null, 2), 'utf-8');
  return { outFile, output };
}

// CLI execution
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = Object.fromEntries(
    process.argv.slice(2).map(arg => {
      const [k, v] = arg.replace(/^--/, '').split('=');
      return [k, v || 'true'];
    })
  );
  const gameMode = args.mode || 'regular';
  const lang = args.lang || 'ja';

  console.log(`[fetch-tasks] Fetching tasks from json.tarkov.dev (mode=${gameMode}, lang=${lang})...`);
  fetchAndSaveTasks({ gameMode, lang })
    .then(({ outFile, output }) => {
      console.log(`[fetch-tasks] Saved ${output.count} tasks to ${outFile}`);
    })
    .catch(err => {
      console.error(`[fetch-tasks] Error: ${err.message}`);
      process.exit(1);
    });
}
