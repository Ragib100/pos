/**
 * Checks GitHub Releases for a newer print-service release (D-065).
 * Compares semver tags like `print-service-v0.2.0` or `v0.2.0`.
 */

export function parseSemver(tag) {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(String(tag || ""));
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function isNewerVersion(latestTag, currentVersion) {
  const latest = parseSemver(latestTag);
  const current = parseSemver(currentVersion);
  if (!latest || !current) return false;
  for (let i = 0; i < 3; i += 1) {
    if (latest[i] !== current[i]) return latest[i] > current[i];
  }
  return false;
}

export async function checkLatestRelease(repoSlug, currentVersion, fetchImpl = fetch) {
  const url = `https://api.github.com/repos/${repoSlug}/releases/latest`;
  const res = await fetchImpl(url, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "pos-print-service" },
  });
  if (!res.ok) {
    return { currentVersion, latestVersion: null, updateAvailable: false, downloadUrl: null };
  }
  const data = await res.json();
  const latestTag = data.tag_name || "";
  const installer = (data.assets || []).find((asset) =>
    /print-service.*\.(exe|msi|zip|ps1)$/i.test(asset.name || ""),
  );
  return {
    currentVersion,
    latestVersion: latestTag || null,
    updateAvailable: isNewerVersion(latestTag, currentVersion),
    downloadUrl: installer?.browser_download_url ?? data.html_url ?? null,
  };
}
