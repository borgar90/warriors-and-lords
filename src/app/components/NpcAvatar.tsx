"use client";

import Image from "next/image";

const NPC_AVATAR_PATHS: Record<string, string> = {
  bandit: "/npc/bandit/bandit.png",
  rogue_scout: "/npc/rogue_scout/rogue_scout.png",
  einar_the_bold: "/npc/einar_the_bold/einar_the_bold.png",
};

function toNpcKey(name: string) {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

export function getNpcAvatarSrc(name: string) {
  return NPC_AVATAR_PATHS[toNpcKey(name)] ?? null;
}

export function NpcAvatar({
  name,
  size = 72,
  className = "",
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  const src = getNpcAvatarSrc(name);

  if (src) {
    return (
      <div
        className={`overflow-hidden rounded-xl border border-stone-700 bg-stone-950 shadow-lg shadow-black/20 ${className}`.trim()}
        style={{ width: size, height: size }}
      >
        <Image
          src={src}
          alt={name}
          width={size}
          height={size}
          className="h-full w-full object-cover"
          priority
        />
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-center rounded-xl border border-dashed border-stone-300 bg-slate-100 text-xl font-bold text-slate-500 ${className}`.trim()}
      style={{ width: size, height: size }}
      aria-label={`${name} placeholder avatar`}
    >
      {name.charAt(0).toUpperCase()}
    </div>
  );
}
