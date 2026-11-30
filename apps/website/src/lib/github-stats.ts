type Listener = () => void;

const REPO_API = "https://api.github.com/repos/FacundoMajda/talkitdown";
const RELEASES_API = REPO_API + "/releases?per_page=100";
const CACHE_KEY = "tid-gh-stats";
const CACHE_TTL = 3_600_000;

export interface GhStats {
  stars: number;
  forks: number;
  downloads: number;
}

const listeners = new Set<Listener>();
let stats: GhStats | null = null;
let started = false;

function readCache(): GhStats | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const cached = JSON.parse(raw) as GhStats & { ts: number };
    if (Date.now() - cached.ts < CACHE_TTL) return cached;
  } catch {
    return null;
  }
  return null;
}

async function refresh(): Promise<void> {
  try {
    const cached = readCache();
    if (cached) {
      stats = cached;
      for (const l of listeners) l();
    }
  } catch {
    return;
  }

  try {
    const [repoRes, relRes] = await Promise.all([
      fetch(REPO_API),
      fetch(RELEASES_API),
    ]);
    if (!repoRes.ok) return;
    const repo = (await repoRes.json()) as {
      stargazers_count?: number;
      forks_count?: number;
    };
    let downloads = 0;
    if (relRes.ok) {
      const releases = (await relRes.json()) as {
        assets?: { download_count?: number }[];
      }[];
      for (const rel of releases)
        for (const asset of rel.assets ?? [])
          downloads += asset.download_count ?? 0;
    }
    const fresh: GhStats = {
      stars: repo.stargazers_count ?? 0,
      forks: repo.forks_count ?? 0,
      downloads,
    };
    stats = fresh;
    try {
      window.localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({ ...fresh, ts: Date.now() })
      );
    } catch {
      // Storage unavailable: refetch next visit.
    }
    for (const l of listeners) l();
  } catch {
    // Network failure: keep cache or stay null.
  }
}

export function subscribeStats(listener: Listener): () => void {
  listeners.add(listener);
  if (!started) {
    started = true;
    void refresh();
  }
  return () => listeners.delete(listener);
}

export function getStatsSnapshot(): GhStats | null {
  return stats;
}

export function getStatsServerSnapshot(): GhStats | null {
  return null;
}
