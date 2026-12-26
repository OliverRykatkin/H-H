/**
 * Uppdaterar ingress och nyckeltal i klienten när en nyare release finns.
 * Element: <p data-live="national-today"> / "national-election" / data-live="party:M" / "valkrets:<slug>" /
 * "kommun:<kod>" / "region:<län>" / "institute:<namn>"; nyckeltal med data-live-metric.
 * Samma mallmotor som vid bygget → samma text för samma data.
 */
import type {
  Area, Constituency, Institutes, Manifest, National, Simulation,
} from "@contracts/contracts";
import { TOTAL_SEATS } from "@contracts/constants";
import { dateSv, signedInt } from "../format";
import { wedgePaths } from "../hemicycle";
import { fetchManifest, fetchVerified, ReleaseError } from "./release";
import { startPoller } from "../islands/livePoll";
import { areaIngress, constituencyIngress, instituteIngress, nationalElectionIngress, nationalTodayIngress, partyIngress } from "../text/ingress";

async function render(kind: string, m: Manifest): Promise<string> {
  const [type, arg] = kind.split(/:(.*)/s);
  const national = await fetchVerified<National>(m, "national.json");
  switch (type) {
    case "national-today":
      return nationalTodayIngress(national);
    case "national-election":
      return nationalElectionIngress(national, await fetchVerified<Simulation>(m, "simulation.json"), m.generatedAt);
    case "party":
      return partyIngress(arg, national, await fetchVerified<Simulation>(m, "simulation.json"));
    case "valkrets":
      return constituencyIngress(await fetchVerified<Constituency>(m, `valkrets/${arg}.json`), national);
    case "kommun":
      return areaIngress(await fetchVerified<Area>(m, `kommun/${arg}.json`));
    case "region":
      return areaIngress(await fetchVerified<Area>(m, `region/${arg}.json`));
    case "institute":
      return instituteIngress(arg, await fetchVerified<Institutes>(m, "institutes.json"));
    default:
      throw new Error(`Okänd live-typ ${type}`);
  }
}

async function updateMetrics(m: Manifest) {
  const els = document.querySelectorAll<HTMLElement>("[data-live-metric]");
  if (!els.length) return;
  const national = await fetchVerified<National>(m, "national.json");
  els.forEach((el) => {
    const [kind, key] = (el.dataset.liveMetric ?? "").split(":");
    if (kind === "bloc-seats") {
      const b = national.blocs.find((x) => x.name === key);
      if (b) el.textContent = `${b.seats} mandat`;
    } else if (kind === "bloc-gap") {
      const b = national.blocs.find((x) => x.name === key);
      if (b) el.textContent = `${signedInt(b.seats - 175)} mot majoritet`;
    } else if (kind === "bloc-num") {
      const b = national.blocs.find((x) => x.name === key);
      if (b) el.textContent = String(b.seats);
    } else if (kind === "date") {
      el.textContent = dateSv(national.referenceDate);
    } else if (kind === "seats") {
      if (national.seats[key] != null) el.textContent = String(national.seats[key]);
    }
  });
  // Hemicykelns prickar följer mandaten.
  const hemi = document.querySelector<SVGSVGElement>("svg[data-hemicycle]");
  if (hemi) {
    for (const w of wedgePaths(national.seats, TOTAL_SEATS)) hemi.querySelector(`path[data-party="${w.party}"]`)?.setAttribute("d", w.d);
  }
}

document.addEventListener("mandatorn:newer-release", async (ev) => {
  const m = (ev as CustomEvent<Manifest>).detail;
  try {
    for (const el of document.querySelectorAll<HTMLElement>("[data-live]")) {
      el.textContent = await render(el.dataset.live ?? "", m);
    }
    await updateMetrics(m);
  } catch (e) {
    const banner = document.getElementById("release-banner");
    if (banner) {
      banner.innerHTML = "";
      const p = document.createElement("p");
      p.className = "banner error";
      p.textContent = e instanceof ReleaseError ? e.message : "Kunde inte uppdatera siffrorna — ladda om sidan.";
      banner.append(p);
    }
  }
});

// ── Nowcast-läge (valnatt): pollning av manifestet ───────────────────────────
let stopNowcast: (() => void) | null = null;

/**
 * Startas av release-bevakaren när senaste manifest har mode "nowcast". Hämtar manifestet
 * var 45:e sekund (pausat när fliken är dold); vid ny release skickas "mandatorn:newer-release"
 * (ingress/nyckeltal) och alltid "mandatorn:nowcast" (live-ön).
 */
export function startNowcastPolling(initial: Manifest): void {
  if (stopNowcast) return;
  let current = initial.release;
  document.dispatchEvent(new CustomEvent("mandatorn:nowcast", { detail: initial }));
  stopNowcast = startPoller(async () => {
    const m = await fetchManifest().catch(() => null);
    if (!m) return;
    if (m.release !== current) {
      current = m.release;
      document.dispatchEvent(new CustomEvent("mandatorn:newer-release", { detail: m }));
    }
    document.dispatchEvent(new CustomEvent("mandatorn:nowcast", { detail: m }));
    if (m.mode !== "nowcast") { stopNowcast?.(); stopNowcast = null; }
  }, { doc: document, setTimer: (fn, ms) => window.setTimeout(fn, ms), clearTimer: (id) => window.clearTimeout(id as number) });
}
