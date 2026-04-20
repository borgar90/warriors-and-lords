"use client";

/**
 * CombatOverlay — interactive PvE combat UI.
 * Phases: terrain pick → round loop (action + zone select) → result flash → end screen.
 */

import { useState, useCallback } from "react";
import { useGameStore } from "../../lib/useGameStore";
import type {
  ActionType,
  ActiveCombat,
  CombatAction,
  Terrain,
  TargetZone,
} from "../../lib/useGameStore";
import { NpcAvatar, getNpcAvatarSrc } from "./NpcAvatar";
import { TERRAIN_DESCRIPTIONS } from "./combatTerrains";

// ---------------------------------------------------------------------------
// Types / helpers
// ---------------------------------------------------------------------------

type Phase = "TERRAIN" | "ROUND" | "RESULT" | "END";

interface Props {
  tierId: number;
  existingCombat: ActiveCombat | null;
  playerHp: number;
  playerMaxHp: number;
  onClose: () => void;
  runAction: (action: ActionType, payload?: Record<string, unknown>) => Promise<void>;
}

const ACTION_LABELS: Record<CombatAction, string> = {
  STRIKE: "Strike",
  POWER_STRIKE: "Power Strike",
  FEINT: "Feint",
  PARRY: "Parry",
  DODGE: "Dodge",
};

const ACTION_COSTS: Record<CombatAction, number> = {
  STRIKE: 15,
  POWER_STRIKE: 30,
  FEINT: 20,
  PARRY: 10,
  DODGE: 20,
};

const ACTION_DESCRIPTIONS: Record<CombatAction, string> = {
  STRIKE: "Reliable attack — beats Dodge",
  POWER_STRIKE: "Heavy hit, high cost — beats Strike & Feint",
  FEINT: "Tricky — beats Parry & Dodge, low cost",
  PARRY: "Deflect — counters Strike & Power Strike",
  DODGE: "Evade — counters Power Strike & Feint",
};

const ZONE_LABELS: Record<TargetZone, string> = {
  HEAD: "Head (50% hit, stuns)",
  TORSO: "Torso (90% hit, full dmg)",
  ARMS: "Arms (70% hit, disarms)",
  LEGS: "Legs (70% hit, slows + breaks armor)",
};

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function Bar({
  value,
  max,
  color,
  label,
}: {
  value: number;
  max: number;
  color: string;
  label: string;
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="mb-1">
      <div className="flex justify-between text-xs text-stone-300 mb-0.5">
        <span>{label}</span>
        <span>
          {Math.max(0, value)} / {max}
        </span>
      </div>
      <div className="h-3 bg-stone-700 rounded overflow-hidden">
        <div
          className="h-full rounded transition-all duration-300"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

/** SVG enemy silhouette with clickable body zones */
function EnemySilhouette({
  selected,
  onSelect,
}: {
  selected: TargetZone | null;
  onSelect: (zone: TargetZone) => void;
}) {
  const highlight = (zone: TargetZone) =>
    selected === zone ? "rgba(251,191,36,0.55)" : "rgba(255,255,255,0.07)";
  const stroke = (zone: TargetZone) =>
    selected === zone ? "#fbbf24" : "#78716c";

  return (
    <svg
      viewBox="0 0 120 240"
      className="w-24 h-48 mx-auto"
      aria-label="Enemy silhouette — click a zone to target"
    >
      {/* HEAD */}
      <ellipse
        cx="60"
        cy="25"
        rx="18"
        ry="22"
        fill={highlight("HEAD")}
        stroke={stroke("HEAD")}
        strokeWidth="2"
        className="cursor-pointer hover:opacity-80"
        onClick={() => onSelect("HEAD")}
        role="button"
        aria-label="Target Head"
      />
      {/* TORSO */}
      <rect
        x="30"
        y="50"
        width="60"
        height="65"
        rx="6"
        fill={highlight("TORSO")}
        stroke={stroke("TORSO")}
        strokeWidth="2"
        className="cursor-pointer hover:opacity-80"
        onClick={() => onSelect("TORSO")}
        role="button"
        aria-label="Target Torso"
      />
      {/* LEFT ARM */}
      <rect
        x="6"
        y="52"
        width="20"
        height="55"
        rx="6"
        fill={highlight("ARMS")}
        stroke={stroke("ARMS")}
        strokeWidth="2"
        className="cursor-pointer hover:opacity-80"
        onClick={() => onSelect("ARMS")}
        role="button"
        aria-label="Target Arms"
      />
      {/* RIGHT ARM */}
      <rect
        x="94"
        y="52"
        width="20"
        height="55"
        rx="6"
        fill={highlight("ARMS")}
        stroke={stroke("ARMS")}
        strokeWidth="2"
        className="cursor-pointer hover:opacity-80"
        onClick={() => onSelect("ARMS")}
        role="button"
        aria-label="Target Arms"
      />
      {/* LEFT LEG */}
      <rect
        x="32"
        y="118"
        width="24"
        height="70"
        rx="6"
        fill={highlight("LEGS")}
        stroke={stroke("LEGS")}
        strokeWidth="2"
        className="cursor-pointer hover:opacity-80"
        onClick={() => onSelect("LEGS")}
        role="button"
        aria-label="Target Legs"
      />
      {/* RIGHT LEG */}
      <rect
        x="64"
        y="118"
        width="24"
        height="70"
        rx="6"
        fill={highlight("LEGS")}
        stroke={stroke("LEGS")}
        strokeWidth="2"
        className="cursor-pointer hover:opacity-80"
        onClick={() => onSelect("LEGS")}
        role="button"
        aria-label="Target Legs"
      />
      {/* Zone labels */}
      <text x="60" y="29" textAnchor="middle" fontSize="7" fill="#d6d3d1" className="pointer-events-none">
        HEAD
      </text>
      <text x="60" y="85" textAnchor="middle" fontSize="7" fill="#d6d3d1" className="pointer-events-none">
        TORSO
      </text>
      <text x="16" y="82" textAnchor="middle" fontSize="6" fill="#d6d3d1" className="pointer-events-none">
        ARM
      </text>
      <text x="104" y="82" textAnchor="middle" fontSize="6" fill="#d6d3d1" className="pointer-events-none">
        ARM
      </text>
      <text x="44" y="158" textAnchor="middle" fontSize="6" fill="#d6d3d1" className="pointer-events-none">
        LEGS
      </text>
      <text x="76" y="158" textAnchor="middle" fontSize="6" fill="#d6d3d1" className="pointer-events-none">
        LEGS
      </text>
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Main overlay
// ---------------------------------------------------------------------------

export default function CombatOverlay({
  tierId,
  existingCombat,
  playerMaxHp,
  onClose,
  runAction,
}: Props) {
  const [phase, setPhase] = useState<Phase>(existingCombat ? "ROUND" : "TERRAIN");
  const [selectedTerrain, setSelectedTerrain] = useState<Terrain>("OPEN_FIELD");
  const [selectedAction, setSelectedAction] = useState<CombatAction>("STRIKE");
  const [selectedZone, setSelectedZone] = useState<TargetZone>("TORSO");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const tierLabel = ["", "Scout", "Mercenary", "Champion"][tierId] ?? "Enemy";

  // ---- Terrain selection confirmed ----
  const handleStartCombat = useCallback(async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await runAction("PVE_START_COMBAT", { tierId, terrain: selectedTerrain });
      const actionError = useGameStore.getState().error;
      if (actionError) {
        setErrorMsg(actionError);
        return;
      }
      // The refreshed state will contain activeCombat from server.
      // We optimistically proceed to ROUND phase. Parent will pass updated combat on re-render.
      setPhase("ROUND");
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Could not start combat.");
    } finally {
      setBusy(false);
    }
  }, [runAction, tierId, selectedTerrain]);

  // ---- Submit a round ----
  const handleSubmitRound = useCallback(async () => {
    if (!existingCombat) {
      setErrorMsg("Combat session expired. Reopen combat and try again.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      // We need the combatId — it lives in the combat object from store
      const combatId = existingCombat.id;
      await runAction("PVE_COMBAT_ROUND", {
        combatId,
        playerAction: selectedAction,
        targetZone: selectedZone,
      });
      const actionError = useGameStore.getState().error;
      if (actionError) {
        setErrorMsg(actionError);
        return;
      }
      // After runAction the store refreshes. The parent will pass us updated state via props.
      // But for immediate animation, we read the most recent round result from updated combat.
      // We'll rely on parent re-render to update combat prop and trigger result display.
      // For now show a RESULT phase moment with the selections.
      setSelectedAction("STRIKE");
      setSelectedZone("TORSO");
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Round failed.");
    } finally {
      setBusy(false);
    }
  }, [existingCombat, selectedAction, selectedZone, runAction]);

  // ---- Flee ----
  const handleFlee = useCallback(async () => {
    if (!confirm("Flee from combat? You will lose some HP and gold.")) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await runAction("PVE_ABORT_COMBAT");
      const actionError = useGameStore.getState().error;
      if (actionError) {
        setErrorMsg(actionError);
        return;
      }
      onClose();
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : "Could not flee.");
      setBusy(false);
    }
  }, [runAction, onClose]);

  const activeCombat = existingCombat;
  // Read the latest round result from roundLog
  const latestRound =
    activeCombat && activeCombat.roundLog.length > 0
      ? activeCombat.roundLog[activeCombat.roundLog.length - 1]
      : null;

  // ---------------------------------------------------------------------------
  // TERRAIN PHASE
  // ---------------------------------------------------------------------------
  if (phase === "TERRAIN") {
    return (
      <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
        <div className="bg-stone-900 border border-amber-700 rounded-xl w-full max-w-lg p-6">
          <h2 className="text-xl font-bold text-amber-400 mb-1">
            {tierLabel} Combat — Choose Terrain
          </h2>
          <p className="text-stone-400 text-sm mb-4">
            Where you fight determines tactical advantages.
          </p>

          <div className="grid grid-cols-1 gap-2 mb-5">
            {(Object.keys(TERRAIN_DESCRIPTIONS) as Terrain[]).map((t) => {
              const info = TERRAIN_DESCRIPTIONS[t];
              return (
                <button
                  key={t}
                  onClick={() => setSelectedTerrain(t)}
                  className={`text-left p-3 rounded-lg border transition-all ${
                    selectedTerrain === t
                      ? "border-amber-500 bg-amber-900/30"
                      : "border-stone-700 bg-stone-800 hover:border-stone-500"
                  }`}
                >
                  <div className="font-semibold text-stone-200 text-sm">{info.label}</div>
                  <div className="text-xs text-amber-400 mt-0.5">{info.playerBonus}</div>
                  <div className="text-xs text-stone-500 mt-0.5">{info.description}</div>
                </button>
              );
            })}
          </div>

          {errorMsg && <p className="text-red-400 text-sm mb-3">{errorMsg}</p>}

          <div className="flex gap-3">
            <button
              onClick={handleStartCombat}
              disabled={busy}
              className="flex-1 bg-red-700 hover:bg-red-600 disabled:opacity-50 text-white font-bold py-2 rounded-lg transition-colors"
            >
              {busy ? "Entering..." : "⚔ Enter Battle"}
            </button>
            <button
              onClick={onClose}
              className="px-4 py-2 border border-stone-600 text-stone-300 hover:text-white rounded-lg"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // ROUND PHASE
  // ---------------------------------------------------------------------------
  if (phase === "ROUND" && activeCombat) {
    const stamina = activeCombat.playerStamina;
    const maxStamina = activeCombat.playerMaxStamina;
    const currentPlayerHp = latestRound?.playerHpAfter ?? activeCombat.playerHpSnapshot;

    return (
      <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4">
        <div className="bg-stone-900 border border-red-900 rounded-xl w-full max-w-2xl p-5">
          {/* Header */}
          <div className="flex justify-between items-center mb-3">
            <h2 className="text-lg font-bold text-red-400">
              ⚔ vs {activeCombat.enemyName}{" "}
              <span className="text-stone-500 text-sm font-normal">
                Lvl {activeCombat.enemyLevel}
              </span>
            </h2>
            <span className="text-stone-500 text-sm">Round {activeCombat.round}</span>
          </div>

          {/* HP + Stamina bars */}
          <div className="grid grid-cols-2 gap-4 mb-4">
            <div>
              <Bar
                value={currentPlayerHp}
                max={playerMaxHp}
                color="#22c55e"
                label="Your HP"
              />
              <Bar value={stamina} max={maxStamina} color="#f59e0b" label="Stamina" />
            </div>
            <div>
              <Bar
                value={activeCombat.enemyHp}
                max={activeCombat.enemyMaxHp}
                color="#ef4444"
                label={activeCombat.enemyName}
              />
              {activeCombat.enemyArmorBroken && (
                <p className="text-xs text-amber-400 mt-1">🛡 Armor broken!</p>
              )}
              {activeCombat.enemySlowedRounds > 0 && (
                <p className="text-xs text-blue-400 mt-1">
                  ❄ Slowed {activeCombat.enemySlowedRounds}r
                </p>
              )}
            </div>
          </div>

          {activeCombat.allies.length > 0 && (
            <div className="mb-4 rounded-lg border border-stone-700 bg-stone-800 p-2">
              <p className="text-[11px] uppercase tracking-wide text-stone-400">Command Squad</p>
              <div className="mt-1 grid gap-1 sm:grid-cols-2">
                {activeCombat.allies.map((ally) => (
                  <div key={ally.memberId} className="rounded bg-stone-900/70 px-2 py-1 text-xs text-stone-200">
                    <div className="flex items-center justify-between">
                      <span>{ally.name}</span>
                      <span className={ally.alive ? "text-emerald-400" : "text-rose-400"}>
                        {ally.alive ? "Active" : "Out"}
                      </span>
                    </div>
                    <div className="text-[10px] text-stone-400">HP {ally.hp}/{ally.maxHp} • CMB {ally.combatSkill}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Latest round result banner */}
          {latestRound && (
            <div className="bg-stone-800 rounded-lg p-3 mb-4 text-sm border border-stone-700">
              <div className="flex gap-4 text-center">
                <div className="flex-1">
                  <div className="text-green-400 font-bold">
                    -{latestRound.playerDamageDealt} dmg to enemy
                  </div>
                  <div className="text-xs text-stone-500">
                    {ACTION_LABELS[latestRound.playerAction]} → {latestRound.targetZone}
                  </div>
                </div>
                <div className="flex-1">
                  <div className="text-red-400 font-bold">
                    -{latestRound.enemyDamageDealt} dmg to you
                  </div>
                  <div className="text-xs text-stone-500">
                    Enemy: {ACTION_LABELS[latestRound.enemyAction]}
                  </div>
                </div>
              </div>
              {latestRound.zoneEffect && (
                <div className="text-amber-300 text-xs mt-1 text-center">
                  {latestRound.zoneEffect}
                </div>
              )}
              {(latestRound.allyDamageDealt > 0 || latestRound.allyDamageTaken > 0) && (
                <div className="mt-1 text-center text-xs text-sky-300">
                  Squad dealt {latestRound.allyDamageDealt} / took {latestRound.allyDamageTaken}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-[1fr_auto] gap-4">
            {/* Actions */}
            <div>
              <p className="text-xs text-stone-400 mb-2 uppercase tracking-wide">Choose Action</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-4">
                {(Object.keys(ACTION_LABELS) as CombatAction[]).map((act) => {
                  const cost = ACTION_COSTS[act];
                  const canAfford = stamina >= cost;
                  return (
                    <button
                      key={act}
                      onClick={() => setSelectedAction(act)}
                      title={ACTION_DESCRIPTIONS[act]}
                      className={`p-2 rounded-lg border text-left transition-all text-xs ${
                        selectedAction === act
                          ? "border-amber-500 bg-amber-900/30 text-amber-300"
                          : canAfford
                          ? "border-stone-600 bg-stone-800 hover:border-stone-400 text-stone-200"
                          : "border-stone-700 bg-stone-900 text-stone-500"
                      }`}
                    >
                      <div className="font-semibold">{ACTION_LABELS[act]}</div>
                      <div className="text-stone-500 text-[10px]">
                        {canAfford ? `${cost} stamina` : "⚡ low stamina"}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Zone labels below actions */}
              {selectedZone && (
                <div className="text-amber-300 text-xs mt-1">
                  Targeting: {ZONE_LABELS[selectedZone]}
                </div>
              )}
            </div>

            {/* Enemy portrait + silhouette */}
            <div className="flex flex-col items-center">
              <p className="text-xs text-stone-400 mb-2 uppercase tracking-wide">Enemy</p>
              <NpcAvatar name={activeCombat.enemyName} />
              <p className="mt-3 text-[11px] text-stone-500 text-center max-w-36">
                {getNpcAvatarSrc(activeCombat.enemyName)
                  ? "Known foe portrait"
                  : "No portrait yet for this enemy"}
              </p>
              <p className="text-xs text-stone-400 mb-2 uppercase tracking-wide">Target Zone</p>
              <EnemySilhouette selected={selectedZone} onSelect={setSelectedZone} />
            </div>
          </div>

          {errorMsg && <p className="text-red-400 text-sm mt-2">{errorMsg}</p>}

          <div className="flex gap-3 mt-4">
            <button
              onClick={handleSubmitRound}
              disabled={busy}
              className="flex-1 bg-red-700 hover:bg-red-600 disabled:opacity-40 text-white font-bold py-2 rounded-lg transition-colors"
            >
              {busy ? "Resolving..." : "⚔ Resolve Turn"}
            </button>
            <button
              onClick={handleFlee}
              disabled={busy}
              className="px-4 py-2 border border-stone-600 text-stone-400 hover:text-red-400 hover:border-red-700 rounded-lg text-sm transition-colors"
            >
              Flee
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // END PHASE — show after combat ends (activeCombat becomes null)
  // ---------------------------------------------------------------------------
  if (!activeCombat && phase === "ROUND") {
    // Combat ended — find the final round in the last prop update
    return (
      <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
        <div className="bg-stone-900 border border-amber-700 rounded-xl w-full max-w-sm p-6 text-center">
          <h2 className="text-2xl font-bold text-amber-400 mb-3">Combat Over</h2>
          <p className="text-stone-300 mb-2">
            Check your event log for the outcome, XP, and loot.
          </p>
          <button
            onClick={onClose}
            className="mt-4 bg-amber-700 hover:bg-amber-600 text-white font-bold py-2 px-6 rounded-lg"
          >
            Continue
          </button>
        </div>
      </div>
    );
  }

  // Fallback — shouldn't reach
  return null;
}
